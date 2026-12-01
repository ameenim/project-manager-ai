process.env.API_RATE='1000000'; process.env.AUTH_RATE='100000';
process.env.SUPER_ADMIN_EMAILS='qaboss@test.co';
const { createApp } = require('../../server/app');
(async () => {
  const app = await createApp({ dbOptions: { memory: true }, opsJobs: false, authRate: 100000 });
  await app.ops.setConfig({ org_features: true }, null); await app.ops.config(true);
  const base = 'http://localhost:5055';
  await new Promise((ok) => app.server.listen(5055, ok));
  const call = async (m,p,b,t)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(t?{authorization:'Bearer '+t}:{})},body:b?JSON.stringify(b):undefined});return {status:r.status,data:await r.json().catch(()=>null)}};
  process.env.SUPER_ADMIN_ALLOW_REGISTER='1';
  await call('POST','/api/auth/register',{name:'Ameen',email:'ameenim@gmail.com',password:'Pm-Test-4821'});
  await call('POST','/api/auth/register',{name:'QA Boss',email:'qaboss@test.co',password:'Pm-Test-4821'});
  await call('POST','/api/auth/register',{name:'Solo Trial',email:'solo@test.co',password:'Pm-Test-4821'});
  delete process.env.SUPER_ADMIN_ALLOW_REGISTER;
  await app.ops.testbed.seed();
  console.log('READY');
})().catch(e=>{console.error(e);process.exit(1)});
