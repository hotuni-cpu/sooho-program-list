using System;
using System.IO;
using System.Net;
using System.Diagnostics;
using System.Text;
using System.Threading;

// Both entry points start the same fixed helper. No URL or browser data is passed to a shell.
static class AstraLauncher {
    const string Extension = "chrome-extension://cmjckiodihaajdippbelmliecflhmnmi/";
    static bool Ready() {
        try {
            var req=(HttpWebRequest)WebRequest.Create("http://127.0.0.1:47863/ready");
            req.Proxy=null;
            req.AllowAutoRedirect=false;
            req.Timeout=700;
            req.ReadWriteTimeout=700;
            req.Headers["Origin"]="https://hotuni-cpu.github.io";
            using(var res=(HttpWebResponse)req.GetResponse())
                return res.StatusCode==HttpStatusCode.OK && res.Headers["X-Sooho-Astra"]=="ready";
        } catch(WebException){return false;}
    }
    static bool Start() {
        using(var mutex=new Mutex(false,@"Local\SoohoAstraLauncher")) {
            try { if(!mutex.WaitOne(12000))return false; } catch(AbandonedMutexException){}
            try {
                if(Ready())return true;
                var dir=AppDomain.CurrentDomain.BaseDirectory;
                var helper=File.ReadAllText(Path.Combine(dir,"helper-path.txt")).Trim();
                if(!File.Exists(Path.Combine(helper,"start-astra.cmd")))return false;
                var info=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"cmd.exe"),"/d /c start-astra.cmd quiet");
                info.WorkingDirectory=helper;
                info.UseShellExecute=false;
                info.CreateNoWindow=true;
                // Keep the long-lived helper off Chrome native messaging pipes.
                info.RedirectStandardInput=true;
                info.RedirectStandardOutput=true;
                info.RedirectStandardError=true;
                var name=@"Local\SoohoReady-"+Guid.NewGuid().ToString("N");
                info.EnvironmentVariables["SOOHO_READY"]=name;
                using(var ready=new EventWaitHandle(false,EventResetMode.ManualReset,name))
                using(var child=Process.Start(info)){
                    return ready.WaitOne(12000) && Ready();
                }
            } finally {mutex.ReleaseMutex();}
        }
    }
    public static int Main(string[] args) {
        bool native=args.Length>=1 && args[0]==Extension;
        if(!native && !(args.Length==2 && args[0]=="--open" &&
            (args[1]=="sooho-astra://start" || args[1]=="sooho-astra://start/")))return 2;
        if(native){
            using(var input=new BinaryReader(Console.OpenStandardInput())){
                if(input.ReadInt32()!=7 || Encoding.UTF8.GetString(input.ReadBytes(7))!="\"start\"")return 2;
            }
        }
        bool ok=false;
        try {ok=Start();} catch(Exception){}
        if(native){
            var json=Encoding.UTF8.GetBytes(ok?"{\"ready\":true}":"{\"ready\":false}");
            using(var output=new BinaryWriter(Console.OpenStandardOutput())){
                output.Write(json.Length);
                output.Write(json);
            }
        }
        return ok?0:1;
    }
}
