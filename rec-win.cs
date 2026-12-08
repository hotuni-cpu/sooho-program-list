// 수호의 프로그램 리스트 — 1번 뷰어의 윈도 녹음기 (2026-12-09 수호: 「ffmpeg 말고 직접 마이크」 → 「1」 윈도 녹음 기능)
// Claude 데스크톱 앱 창은 마이크를 막아서(getUserMedia NotAllowedError), 윈도에 원래 있는 녹음 기능(winmm waveIn)을 직접 부른다.
// 뷰어가 이 파일을 윈도의 C# 컴파일러(csc.exe, .NET Framework 4 — 윈도 10·11 에 들어 있음)로 soohorec<번호>.exe 로 만들어 실행한다.
// C# 5 문법만 쓴다(csc 4.x).
//
//   soohorec list            → 줄마다 「D<tab>번호<tab>장치 이름」(이름은 윈도가 31글자로 자름)
//   soohorec rec <번호>      → 장치를 열고 「READY」, 그다음 표준 입력 줄:
//        g <wav 경로>   녹음 시작(48kHz·16비트·스테레오 wav)
//        q              녹음 끝(파일을 닫고 「END<tab>프레임 수」)
//        p / r          잠깐 멈춤 / 다시(멈춘 동안 들어온 소리는 버린다 — 같은 파일에 이어 붙음)
//        x              녹음하지 않고 끝
//      녹음하는 동안 약 0.05초마다 「S<tab>지금까지 녹음된 프레임 수<tab>그동안의 가장 큰 소리(0~32767)」
//      → 뷰어는 「받은 때 − 프레임 수/48000」 중 가장 작은 값으로 녹음이 시작된 때를 잰다.
//   soohorec live <번호>     → 장치를 열고 「READY」, 곧바로 0.01초마다 「P<tab>base64」(24kHz·16비트·모노 조각) — 튜너 등 실시간 소리용.
//      표준 입력에 「x」(또는 입력이 끊기면) 끝 (2026-12-09 수호: 「그럼 이제 튜너도 그렇게 고쳐 줘」)
using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;

public static class SoohoRec
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WAVEINCAPS
    {
        public ushort wMid; public ushort wPid; public uint vDriverVersion;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szPname;
        public uint dwFormats; public ushort wChannels; public ushort wReserved1;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct WAVEFORMATEX
    {
        public ushort wFormatTag; public ushort nChannels; public uint nSamplesPerSec; public uint nAvgBytesPerSec;
        public ushort nBlockAlign; public ushort wBitsPerSample; public ushort cbSize;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct WAVEHDR
    {
        public IntPtr lpData; public uint dwBufferLength; public uint dwBytesRecorded; public IntPtr dwUser;
        public uint dwFlags; public uint dwLoops; public IntPtr lpNext; public IntPtr reserved;
    }

    [DllImport("winmm.dll")] static extern int waveInGetNumDevs();
    [DllImport("winmm.dll", CharSet = CharSet.Unicode, EntryPoint = "waveInGetDevCapsW")] static extern int waveInGetDevCaps(IntPtr id, ref WAVEINCAPS c, int size);
    [DllImport("winmm.dll")] static extern int waveInOpen(out IntPtr h, int id, ref WAVEFORMATEX f, IntPtr cb, IntPtr inst, int flags);
    [DllImport("winmm.dll")] static extern int waveInPrepareHeader(IntPtr h, IntPtr hdr, int size);
    [DllImport("winmm.dll")] static extern int waveInUnprepareHeader(IntPtr h, IntPtr hdr, int size);
    [DllImport("winmm.dll")] static extern int waveInAddBuffer(IntPtr h, IntPtr hdr, int size);
    [DllImport("winmm.dll")] static extern int waveInStart(IntPtr h);
    [DllImport("winmm.dll")] static extern int waveInReset(IntPtr h);
    [DllImport("winmm.dll")] static extern int waveInClose(IntPtr h);

    const int CALLBACK_EVENT = 0x50000, WHDR_DONE = 1;
    static StreamWriter O;
    static volatile string goPath = null;
    static volatile bool quit = false, exitNow = false, paused = false;

    public static int Main(string[] a)
    {
        O = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        O.AutoFlush = true;
        try { return Run(a); }
        catch (Exception e) { O.WriteLine("E\t" + e.Message.Replace("\r", " ").Replace("\n", " ")); return 3; }
    }

    static void ReadIn()
    {
        try
        {
            StreamReader rd = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
            string l;
            while ((l = rd.ReadLine()) != null)
            {
                l = l.Trim();
                if (l.StartsWith("g ")) goPath = l.Substring(2).Trim();
                else if (l == "q") quit = true;
                else if (l == "p") paused = true;
                else if (l == "r") paused = false;
                else if (l == "x") { exitNow = true; quit = true; }
            }
        }
        catch (Exception) { }
        quit = true; if (goPath == null) exitNow = true;   // 뷰어가 사라지면(입력이 끊기면) 녹음을 끝낸다
    }

    // wav 머리말(44바이트)을 쓰고 원래 자리로 돌아간다
    static void WriteHeader(FileStream fs, long dataLen, int rate, int ch)
    {
        long pos = fs.Position;
        MemoryStream m = new MemoryStream(44);
        BinaryWriter bw = new BinaryWriter(m);
        bw.Write(Encoding.ASCII.GetBytes("RIFF")); bw.Write((int)(36 + dataLen)); bw.Write(Encoding.ASCII.GetBytes("WAVE"));
        bw.Write(Encoding.ASCII.GetBytes("fmt ")); bw.Write(16); bw.Write((short)1); bw.Write((short)ch); bw.Write(rate);
        bw.Write(rate * ch * 2); bw.Write((short)(ch * 2)); bw.Write((short)16);
        bw.Write(Encoding.ASCII.GetBytes("data")); bw.Write((int)dataLen);
        bw.Flush();
        fs.Seek(0, SeekOrigin.Begin); fs.Write(m.ToArray(), 0, 44);
        fs.Seek(pos < 44 ? 44 : pos, SeekOrigin.Begin);
    }

    static int Run(string[] a)
    {
        if (a.Length > 0 && a[0] == "list")
        {
            int n = waveInGetNumDevs();
            for (int i = 0; i < n; i++)
            {
                WAVEINCAPS c = new WAVEINCAPS();
                if (waveInGetDevCaps(new IntPtr(i), ref c, Marshal.SizeOf(typeof(WAVEINCAPS))) == 0) O.WriteLine("D\t" + i + "\t" + c.szPname);
            }
            return 0;
        }
        int dev = a.Length > 1 ? int.Parse(a[1]) : -1;
        const int rate = 48000, ch = 2;
        WAVEFORMATEX f = new WAVEFORMATEX();
        f.wFormatTag = 1; f.nChannels = ch; f.nSamplesPerSec = rate; f.wBitsPerSample = 16;
        f.nBlockAlign = ch * 2; f.nAvgBytesPerSec = rate * ch * 2; f.cbSize = 0;
        AutoResetEvent ev = new AutoResetEvent(false);
        IntPtr h;
        int r = waveInOpen(out h, dev, ref f, ev.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, CALLBACK_EVENT);
        if (r != 0) { O.WriteLine("E\topen " + r); return 2; }

        // 10ms 조각 16개(0.16초) — 작게 잘라야 녹음 시각을 촘촘히 알 수 있다
        int N = 16, frames = 480, bytes = frames * ch * 2, hs = Marshal.SizeOf(typeof(WAVEHDR));
        int flagsOff = (int)Marshal.OffsetOf(typeof(WAVEHDR), "dwFlags"), recOff = (int)Marshal.OffsetOf(typeof(WAVEHDR), "dwBytesRecorded");
        IntPtr[] hd = new IntPtr[N];
        for (int i = 0; i < N; i++)
        {
            WAVEHDR w = new WAVEHDR();
            w.lpData = Marshal.AllocHGlobal(bytes); w.dwBufferLength = (uint)bytes;
            hd[i] = Marshal.AllocHGlobal(hs);
            Marshal.StructureToPtr(w, hd[i], false);
            waveInPrepareHeader(h, hd[i], hs);
            waveInAddBuffer(h, hd[i], hs);
        }
        bool live = a.Length > 0 && a[0] == "live";
        Thread t = new Thread(ReadIn); t.IsBackground = true; t.Start();
        O.WriteLine("READY");
        while (!live && goPath == null && !exitNow) Thread.Sleep(1);

        long total = 0;
        if (!exitNow && (live || goPath != null))
        {
            FileStream fs = live ? null : new FileStream(goPath, FileMode.Create, FileAccess.Write, FileShare.ReadWrite);
            byte[] mono = new byte[bytes / 4 + 4];
            if (fs != null) WriteHeader(fs, 0, rate, ch);   // 녹음 중에도 바른 wav 로 열리게 머리말을 먼저 쓰고 1초마다 길이를 고친다 (2026-12-09: 끝나기 전에 틀면 「no supported source」)
            byte[] buf = new byte[bytes];
            int idx = 0, peak = 0; long lastPrint = 0, lastHead = 0; bool stopping = false;
            waveInStart(h);
            while (true)
            {
                ev.WaitOne(20);
                if (quit && !stopping) { stopping = true; waveInReset(h); Thread.Sleep(30); }
                int got = 0;
                while (got < N && (Marshal.ReadInt32(hd[idx], flagsOff) & WHDR_DONE) != 0)
                {
                    int n = Marshal.ReadInt32(hd[idx], recOff);
                    if (n > 0 && paused && !live) n = 0;   // 잠깐 멈춘 동안은 쓰지 않는다
                    if (n > 0)
                    {
                        Marshal.Copy(Marshal.ReadIntPtr(hd[idx]), buf, 0, n);
                        if (!live)
                        {   // 녹음 크기 2배 (2026-12-09 수호: 「50% 더 크게」 → 「좀 더 올려 줘」) — 큰 소리는 24576 넘는 부분을 0.35배로 눌러(부드러운 리미터) 찌그러짐을 줄인다
                            for (int k = 0; k + 1 < n; k += 2)
                            {
                                int v = (short)(buf[k] | (buf[k + 1] << 8)) * 2;
                                if (v > 24576) v = 24576 + (v - 24576) * 35 / 100; else if (v < -24576) v = -24576 + (v + 24576) * 35 / 100;
                                if (v > 32767) v = 32767; else if (v < -32768) v = -32768;
                                buf[k] = (byte)(v & 0xff); buf[k + 1] = (byte)((v >> 8) & 0xff);
                            }
                        }
                        if (fs != null) fs.Write(buf, 0, n);
                        if (live)
                        {   // 스테레오 48kHz → 모노 24kHz (두 프레임·두 채널 평균)
                            int m = 0;
                            for (int k = 0; k + 7 < n; k += 8)
                            {
                                int v = ((short)(buf[k] | (buf[k + 1] << 8)) + (short)(buf[k + 2] | (buf[k + 3] << 8)) + (short)(buf[k + 4] | (buf[k + 5] << 8)) + (short)(buf[k + 6] | (buf[k + 7] << 8))) / 4;
                                mono[m++] = (byte)(v & 0xff); mono[m++] = (byte)((v >> 8) & 0xff);
                            }
                            O.WriteLine("P\t" + Convert.ToBase64String(mono, 0, m));
                        }
                        for (int k = 0; k + 1 < n; k += 2)
                        {
                            int s = (short)(buf[k] | (buf[k + 1] << 8));
                            if (s < 0) s = -s;
                            if (s > peak) peak = s;
                        }
                        total += n / (ch * 2);
                    }
                    Marshal.WriteInt32(hd[idx], recOff, 0);
                    if (!stopping) waveInAddBuffer(h, hd[idx], hs);
                    else Marshal.WriteInt32(hd[idx], flagsOff, Marshal.ReadInt32(hd[idx], flagsOff) & ~WHDR_DONE);
                    idx = (idx + 1) % N; got++;
                }
                if (!live && !stopping && total - lastPrint >= 2400) { O.WriteLine("S\t" + total + "\t" + peak); lastPrint = total; peak = 0; }
                if (fs != null && !stopping && total - lastHead >= rate) { WriteHeader(fs, total * ch * 2, rate, ch); fs.Flush(); lastHead = total; }
                if (stopping) break;
            }
            if (fs != null) { WriteHeader(fs, total * ch * 2, rate, ch); fs.Flush(); fs.Close(); }
        }
        else waveInReset(h);
        for (int i = 0; i < N; i++) { waveInUnprepareHeader(h, hd[i], hs); }
        waveInClose(h);
        O.WriteLine("END\t" + total);
        return 0;
    }
}
