# 드럼 싱크를 실제 녹음으로 재기 (2026-12-24)
사람이 드럼 시각을 적어 둔 공개 녹음 23곡(MDB Drums, CC BY-NC-SA 4.0 — 재는 데만 쓰고 저장소에는 넣지 않는다)으로 첫 박 맞추기를 잰다.
1. `git clone --depth 1 https://github.com/CarlSouthall/MDBDrums /tmp/mdb/MDBDrums`
2. full_mix·drum_only 를 44100Hz 한 채널 f32le 로 `/tmp/lab/pcm/<곡>.mix`, `.drum`
3. 곡마다 `Downbeat.run` + `Downbeat.sharpen` 결과를 `/tmp/lab/db.json` 에 `{ '<곡>.mix': {o, s} }`
4. `node final.js 1` (지금 것) · `V=옛viewer.html node final.js 1` (옛 것)
