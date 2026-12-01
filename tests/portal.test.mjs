import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker,{customerToken,isAdmin,itemInput} from '../dist/server/index.js';
const origin='https://portal.example';
class D1{
 constructor(){this.db=new DatabaseSync(':memory:');this.db.exec(readFileSync(new URL('../drizzle/0000_portal.sql',import.meta.url),'utf8'));this.db.exec('PRAGMA foreign_keys=ON');}
 async batch(statements){this.db.exec('BEGIN');try{const result=[];for(const statement of statements)result.push(await statement.run());this.db.exec('COMMIT');return result;}catch(error){this.db.exec('ROLLBACK');throw error;}}
 prepare(sql){const db=this.db;let args=[];const statement={bind(...values){args=values;return statement;},async first(){return db.prepare(sql).get(...args)||null;},async all(){return{results:db.prepare(sql).all(...args)};},async run(){const r=db.prepare(sql).run(...args);return{meta:{changes:Number(r.changes)}};}};return statement;}
}
function context(){return{DB:new D1(),ADMIN_EMAIL:'owner@example.test',ACCESS_AUD:'test-access-audience',ENVIRONMENT:'staging',CUSTOMER_LINK_SECRET:'test-secret-only-32-characters-long'};}
function request(path,{method='GET',data,token,owner=false,other=false,foreign=false,headers={}}={}){
 const h={...headers};if(method!=='GET')h.Origin=foreign?'https://other.example':origin;
 if(data!==undefined)h['Content-Type']='application/json';
 if(token)h.Authorization='Bearer '+token;
 if(owner||other){h['oai-authenticated-user-id']='verified-test-user';h['oai-authenticated-user-email']=owner?'owner@example.test':'someone@example.test';}
 return new Request(origin+path,{method,headers:h,...(data===undefined?{}:{body:JSON.stringify(data)})});
}
async function call(env,path,opts){const ctx=opts?.owner||opts?.other?{access:{aud:env.ACCESS_AUD,getIdentity:async()=>({email:opts.owner?'owner@example.test':'someone@example.test'})}}:{};const response=await worker.fetch(request(path,opts),env,ctx);return{status:response.status,body:await response.json()};}
async function create(env,name='Cliente de prueba'){const r=await call(env,'/api/lists',{method:'POST',data:{customer_name:name}});assert.equal(r.status,201);const u=new URL(r.body.share_url);return{id:r.body.id,token:u.hash.slice(1),url:r.body.share_url};}
async function add(env,list,fields={}){const r=await call(env,'/api/lists/'+list.id+'/items',{method:'POST',token:list.token,data:{name:'Tenis',quantity:2,details:'Talla 38, negro',product_url:'https://shop.example/product',notes:'Alternativa azul',...fields}});assert.equal(r.status,201);return(await call(env,'/api/lists/'+list.id,{token:list.token})).body.items.at(-1);}
test('public landing and assets render; anonymous admin stays protected without Access',async()=>{
 const env=context();for(const path of ['/','/styles.css','/app.js']){const r=await worker.fetch(request(path),env);assert.equal(r.status,200);assert.ok((await r.text()).length>100);}
 const admin=await worker.fetch(request('/admin'),env);assert.equal(admin.status,403);assert.equal(admin.headers.get('Location'),null);
 assert.equal((await call(env,'/api/admin/lists')).status,403);
 assert.equal((await call(env,'/api/admin/lists',{other:true})).status,403);
 assert.equal(await isAdmin(request('/',{headers:{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'owner@example.test','Cf-Access-Authenticated-User-Email':'owner@example.test'}}),env),false);
});
test('customer list and items are shared online; a new request sees previously stored items',async()=>{
 const env=context(),list=await create(env);await add(env,list);
 const r=await call(env,'/api/lists/'+list.id,{token:list.token});assert.equal(r.status,200);assert.equal(r.body.items.length,1);assert.equal(r.body.items[0].quantity,2);assert.equal(r.body.items[0].purchased,0);
 const admin=await call(env,'/api/admin/lists',{owner:true});assert.equal(admin.body.lists[0].item_count,1);assert.equal(admin.body.lists[0].purchased_count,0);
});
test('customer tokens cannot read, write, or remove another customer list',async()=>{
 const env=context(),a=await create(env,'Cliente A'),b=await create(env,'Cliente B');const item=await add(env,b);
 assert.equal((await call(env,'/api/lists/'+b.id,{token:a.token})).status,404);
 assert.equal((await call(env,'/api/lists/'+b.id+'/items/'+item.id,{method:'DELETE',token:a.token,data:{revision:0}})).status,404);
 assert.equal((await call(env,'/api/lists/'+b.id)).status,404);
 assert.equal((await call(env,'/api/lists/'+b.id,{token:(b.token[0]==='A'?'B':'A')+b.token.slice(1)})).status,404);
});
test('only admin can mark bought, and customers see that status on their own list',async()=>{
 const env=context(),list=await create(env),item=await add(env,list);
 assert.equal((await call(env,'/api/admin/items/'+item.id,{method:'PATCH',token:list.token,data:{purchased:true,revision:0}})).status,403);
 const r=await call(env,'/api/admin/items/'+item.id,{owner:true,method:'PATCH',data:{purchased:true,revision:0}});assert.equal(r.status,200);
 const view=await call(env,'/api/lists/'+list.id,{token:list.token});assert.equal(view.body.items[0].purchased,1);assert.ok(view.body.items[0].purchased_at);
 const admin=await call(env,'/api/admin/lists',{owner:true});assert.equal(admin.body.lists[0].purchased_count,1);
});
test('a purchase blocks pending client edits and removals even if its form was already open',async()=>{
 const env=context(),list=await create(env),item=await add(env,list);
 await call(env,'/api/admin/items/'+item.id,{owner:true,method:'PATCH',data:{purchased:true,revision:0}});
 const edit=await call(env,'/api/lists/'+list.id+'/items/'+item.id,{token:list.token,method:'PATCH',data:{name:'Otro',quantity:1,revision:0}});
 assert.equal(edit.status,409);
 assert.equal((await call(env,'/api/lists/'+list.id+'/items/'+item.id,{token:list.token,method:'DELETE',data:{revision:0}})).status,409);
});
test('stale revisions cannot overwrite newer edits or checkbox updates',async()=>{
 const env=context(),list=await create(env),item=await add(env,list);
 const path='/api/lists/'+list.id+'/items/'+item.id;
 assert.equal((await call(env,path,{token:list.token,method:'PATCH',data:{name:'Modelo nuevo',quantity:1,revision:0}})).status,200);
 assert.equal((await call(env,path,{token:list.token,method:'PATCH',data:{name:'Modelo viejo',quantity:1,revision:0}})).status,409);
 assert.equal((await call(env,'/api/admin/items/'+item.id,{owner:true,method:'PATCH',data:{purchased:true,revision:0}})).status,409);
 assert.equal((await call(env,path.split('/items/')[0],{token:list.token})).body.items[0].name,'Modelo nuevo');
});
test('withdrawal retains history for admin and hides the item from the customer',async()=>{
 const env=context(),list=await create(env),item=await add(env,list);
 assert.equal((await call(env,'/api/lists/'+list.id+'/items/'+item.id,{token:list.token,method:'DELETE',data:{revision:0}})).status,200);
 assert.equal((await call(env,'/api/lists/'+list.id,{token:list.token})).body.items.length,0);
 const detail=await call(env,'/api/admin/lists/'+list.id,{owner:true});assert.equal(detail.body.items.length,1);assert.equal(detail.body.items[0].removed,1);assert.equal(detail.body.share_url,list.url);
});
test('admin can return a purchased item to pending, without changing its data',async()=>{
 const env=context(),list=await create(env),item=await add(env,list);
 await call(env,'/api/admin/items/'+item.id,{owner:true,method:'PATCH',data:{purchased:true,revision:0}});
 assert.equal((await call(env,'/api/admin/items/'+item.id,{owner:true,method:'PATCH',data:{purchased:false,revision:1}})).status,200);
 const view=(await call(env,'/api/lists/'+list.id,{token:list.token})).body.items[0];assert.equal(view.purchased,0);assert.equal(view.purchased_at,null);assert.equal(view.name,item.name);
});
test('validation rejects unsafe URLs, fractional quantities and client status tampering',()=>{
 for(const product_url of ['javascript:alert(1)','data:text/html,test','https://user:secret@example.test'])assert.throws(()=>itemInput({name:'Producto',quantity:1,product_url}));
 assert.throws(()=>itemInput({name:'Producto',quantity:1.5}));
 assert.throws(()=>itemInput({name:'Producto',quantity:1,purchased:true}));
 assert.throws(()=>itemInput({name:' ',quantity:1}));
});
test('cross-site writes and oversized bodies are rejected without creating records',async()=>{
 const env=context();
 assert.equal((await call(env,'/api/lists',{method:'POST',foreign:true,data:{customer_name:'No permitido'}})).status,403);
 assert.equal((await call(env,'/api/lists',{method:'POST',data:{customer_name:'X',padding:'x'.repeat(17000)}})).status,413);
 assert.equal((await call(env,'/api/admin/lists',{owner:true})).body.lists.length,0);
});
test('public creation is limited and fails visibly when database or configuration is missing',async()=>{
 const env=context();
 for(let i=0;i<10;i++)await create(env);
 assert.equal((await call(env,'/api/lists',{method:'POST',data:{customer_name:'Número 11'}})).status,429);
 assert.equal((await call({},'/api/health')).status,503);
});
test('list access signatures are deterministic per list and change with the server secret',async()=>{
 const env=context(),id=crypto.randomUUID();assert.equal(await customerToken(id,env),await customerToken(id,env));assert.notEqual(await customerToken(id,env),await customerToken(crypto.randomUUID(),env));assert.notEqual(await customerToken(id,env),await customerToken(id,{...env,CUSTOMER_LINK_SECRET:'different-test-secret'}));
});


test('admin authorization requires the configured Access application and verified owner identity',async()=>{
 const env=context(),req=request('/api/admin/lists');
 assert.equal(await isAdmin(req,env,{access:{aud:'another-app',getIdentity:async()=>({email:env.ADMIN_EMAIL})}}),false);
 assert.equal(await isAdmin(req,env,{access:{aud:env.ACCESS_AUD,getIdentity:async()=>({email:'other@example.test'})}}),false);
 assert.equal(await isAdmin(req,env,{access:{aud:env.ACCESS_AUD,getIdentity:async()=>({email:env.ADMIN_EMAIL.toUpperCase()})}}),true);
 assert.equal(await isAdmin(req,env,{access:{aud:env.ACCESS_AUD,getIdentity:async()=>{throw new Error('identity unavailable');}}}),false);
 assert.equal(await isAdmin(req,{...env,ACCESS_AUD:''},{access:{aud:'',getIdentity:async()=>({email:env.ADMIN_EMAIL})}}),false);
});
test('staging health is explicit and incomplete Access setup prevents accepting client lists',async()=>{
 const env=context();const health=await call(env,'/api/health');assert.equal(health.status,200);assert.equal(health.body.environment,'staging');
 delete env.ACCESS_AUD;
 assert.equal((await call(env,'/api/lists',{method:'POST',data:{customer_name:'Not ready'}})).status,503);
 assert.equal((await env.DB.prepare('SELECT COUNT(*) AS total FROM shopping_lists').first()).total,0);
});
