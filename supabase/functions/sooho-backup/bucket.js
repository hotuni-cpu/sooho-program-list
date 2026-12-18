// R2's S3 endpoint is independent of the Workers request path.
// Only use credentials restricted to the configured private bucket.
export function s3Bucket(sdk, env) {
  const account=env('R2_ACCOUNT_ID'), Bucket=env('R2_BUCKET');
  if(!/^[0-9a-f]{32}$/.test(account)||!/^[-a-z0-9]{3,63}$/.test(Bucket)||!env('R2_ACCESS_KEY_ID')||!env('R2_SECRET_ACCESS_KEY'))throw Error('R2 configuration');
  const client=new sdk.S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',
    forcePathStyle:true,maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',
    credentials:{accessKeyId:env('R2_ACCESS_KEY_ID'),secretAccessKey:env('R2_SECRET_ACCESS_KEY')}});
  const call=(Command,opt)=>client.send(new Command({Bucket,...opt}));
  return {
    portable:true,
    async head(Key){
      try{
        const row=await call(sdk.HeadObjectCommand,{Key});
        return {key:Key,size:row.ContentLength,customMetadata:row.Metadata||{}};
      }catch(e){if(e.name==='NotFound'||e.$metadata?.httpStatusCode===404)return null;throw e;}
    },
    async get(Key,opt={}){
      const r=opt.range;
      let data;
      try{data=await call(sdk.GetObjectCommand,{Key,...(r?{Range:'bytes='+r.offset+'-'+(r.length==null?'':r.offset+r.length-1)}:{})});}
      catch(e){if(e.name==='NoSuchKey'||e.$metadata?.httpStatusCode===404)return null;throw e;}
      const body=data.Body instanceof ReadableStream?data.Body:data.Body.transformToWebStream();
      const etag=data.ETag?.replaceAll('"','');
      const hash=data.Metadata?.sha256;
      return {body,etag,httpEtag:data.ETag,size:data.ContentRange?Number(data.ContentRange.split('/')[1]):data.ContentLength,
        range:r?{offset:r.offset,length:data.ContentLength}:undefined,httpMetadata:{contentType:data.ContentType},
        checksums:hash?{toJSON:()=>({sha256:hash})}:undefined,
        text:()=>new Response(body).text(),json:()=>new Response(body).json(),arrayBuffer:()=>new Response(body).arrayBuffer()};
    },
    async put(Key,Body,opt={}){
      const cond=opt.onlyIf||{};
      try{
        const out=await call(sdk.PutObjectCommand,{Key,Body:Body instanceof ArrayBuffer?new Uint8Array(Body):Body,ContentType:opt.httpMetadata?.contentType||'application/octet-stream',
          ...(opt.sha256||opt.customMetadata?{Metadata:{...opt.customMetadata,...(opt.sha256?{sha256:opt.sha256}:{})}}:{}),
          ...(cond.etagMatches?{IfMatch:'"'+cond.etagMatches+'"'}:{}),...(cond.etagDoesNotMatch?{IfNoneMatch:cond.etagDoesNotMatch}:{})});
        return {etag:out.ETag};
      }catch(e){if(opt.onlyIf&&[409,412].includes(e.$metadata?.httpStatusCode))return null;throw e;}
    },
    async delete(Key){await call(sdk.DeleteObjectCommand,{Key});},
    async list({prefix,cursor,limit,include}){
      const withMeta=include?.includes('customMetadata');
      if(withMeta)limit=Math.min(20,limit||20);
      const data=await call(sdk.ListObjectsV2Command,{Prefix:prefix,ContinuationToken:cursor,MaxKeys:limit});
      const objects=(data.Contents||[]).map(o=>({key:o.Key,size:o.Size,uploaded:o.LastModified,etag:o.ETag?.replaceAll('"','')}));
      if(withMeta)for(let i=0;i<objects.length;i+=4)await Promise.all(objects.slice(i,i+4).map(async o=>{
        o.customMetadata=(await this.head(o.key))?.customMetadata;
      }));
      return {objects,
        truncated:!!data.IsTruncated,cursor:data.NextContinuationToken};
    }
  };
}
