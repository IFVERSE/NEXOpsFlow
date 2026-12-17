import 'server-only';

// Never send a Supabase bearer token to a user-supplied hostname or plaintext remote service.
export function workerUrl(path:'/workspace'|'/websites/verify'|'/health'){
  const url=new URL(path,process.env.NEXOPS_WORKER_URL||'http://127.0.0.1:8080');
  if(url.username||url.password||!(url.protocol==='https:'||
    (url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))){
    throw new Error('Invalid worker origin');
  }
  return url;
}
