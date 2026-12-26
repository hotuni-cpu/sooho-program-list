// Only this trusted launcher is a module. Agent JS is data, with Deno permissions limited by score4.py.
const [video, library] = Deno.args;
const code=await Deno.readTextFile('analysis.txt');
const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;
const raw=()=>new Response(Deno.stdin.readable).bytes();
const alpha=async()=>{
  const module={exports:{}};
  const libraryCode=await Deno.readTextFile(library);
  new Function('module','exports',libraryCode.replace('static webPlatform = Environment._detectWebPlatform();','static webPlatform = WebPlatform.NodeJs;'))(module,module.exports);
  return module.exports;
};
await new AsyncFunction('video','raw','alpha','"use strict";\n'+code)(video,raw,alpha);
