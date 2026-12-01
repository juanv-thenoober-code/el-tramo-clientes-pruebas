class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json;charset=utf-8'}});
const missing=()=>{throw new HttpError(404,'No encontramos esta lista o el enlace no es válido.');};
// Cloudflare supplies this verified Access context. Request headers alone are never an identity.
export async function isAdmin(request,env,ctx={}){
 if(!env.ADMIN_EMAIL||!env.ACCESS_AUD||ctx.access?.aud!==env.ACCESS_AUD||typeof ctx.access?.getIdentity!=='function')return false;
 try{const identity=await ctx.access.getIdentity();return typeof identity?.email==='string'&&identity.email.toLowerCase()===env.ADMIN_EMAIL.toLowerCase();}catch{return false;}
}
function admin(allowed){if(allowed!==true)throw new HttpError(403,'Acceso administrativo no autorizado. Ingresá mediante Cloudflare Access.');}
function text(value,max,label,required=false){if(value===undefined&&!required)return '';if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))throw new HttpError(400,'Revisá '+label+'. Máximo '+max+' caracteres.');return value.trim();}
export function itemInput(body){
 if('purchased'in body||'removed'in body||'list_id'in body)throw new HttpError(400,'El estado de compra lo administra El Tramo.');
 if(!Number.isInteger(body.quantity)||body.quantity<1||body.quantity>99)throw new HttpError(400,'La cantidad debe estar entre 1 y 99.');
 const product_url=text(body.product_url,1500,'el enlace');
 if(product_url){let u;try{u=new URL(product_url);}catch{throw new HttpError(400,'Ingresá un enlace completo.');}if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw new HttpError(400,'Usá un enlace http o https sin credenciales.');}
 return{name:text(body.name,120,'el producto',true),quantity:body.quantity,details:text(body.details,200,'la talla o color'),product_url,notes:text(body.notes,1000,'las notas')};
}
function revision(body){if(!Number.isInteger(body.revision)||body.revision<0)throw new HttpError(400,'Actualizá la lista y volvé a intentar.');return body.revision;}
async function bodyJSON(request){
 if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))throw new HttpError(415,'Formato no válido.');
 const reader=request.body?.getReader();if(!reader)throw new HttpError(400,'Faltan datos.');
 let size=0;const chunks=[];
 while(true){const{done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();throw new HttpError(413,'La solicitud es demasiado grande.');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 try{const value=JSON.parse(new TextDecoder().decode(bytes));if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value;}catch{throw new HttpError(400,'Revisá los datos enviados.');}
}
async function key(env){if(!env.CUSTOMER_LINK_SECRET)throw new HttpError(503,'El portal todavía no está configurado.');return crypto.subtle.importKey('raw',new TextEncoder().encode(env.CUSTOMER_LINK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
const bytes=id=>new TextEncoder().encode('el-tramo:customer:'+id);
export async function customerToken(id,env){const signature=new Uint8Array(await crypto.subtle.sign('HMAC',await key(env),bytes(id)));return btoa(String.fromCharCode(...signature)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');}
async function customer(request,env,id){
 if(!uuid.test(id))missing();
 const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];if(!token)missing();
 let sig;try{sig=Uint8Array.from(atob(token.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0));}catch{missing();}
 if(!await crypto.subtle.verify('HMAC',await key(env),sig,bytes(id)))missing();
 const list=await env.DB.prepare('SELECT * FROM shopping_lists WHERE id = ?').bind(id).first();if(!list)missing();return list;
}
async function shareUrl(request,env,id){return new URL(request.url).origin+'/lista/'+id+'#'+await customerToken(id,env);}
async function limit(env,input,max,seconds=600){
 const hash=await customerToken(input,env),window=Math.floor(Date.now()/1000/seconds)*seconds;
 const row=await env.DB.prepare('INSERT INTO request_limits(key,window_start,hits) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN window_start=excluded.window_start THEN hits+1 ELSE 1 END,window_start=excluded.window_start RETURNING hits').bind(hash,window).first();
 if(row.hits>max)throw new HttpError(429,'Hubo muchos intentos. Esperá unos minutos y volvé a intentar.');
}
async function getList(env,id,removed=false){
 const list=await env.DB.prepare('SELECT * FROM shopping_lists WHERE id = ?').bind(id).first();if(!list)missing();
 const rows=await env.DB.prepare('SELECT * FROM shopping_items WHERE list_id = ?'+(removed?'':' AND removed = 0')+' ORDER BY created_at,id').bind(id).all();return{...list,items:rows.results};
}
async function change(env,statement,id){const results=await env.DB.batch([statement,env.DB.prepare('UPDATE shopping_lists SET updated_at = ? WHERE id = ?').bind(new Date().toISOString(),id)]);return results[0];}
const conflict=()=>{throw new HttpError(409,'Este artículo cambió o ya se compró. Actualizá la lista y revisalo.');};
export default{async fetch(request,env,ctx={}){
 try{
  const url=new URL(request.url),path=url.pathname,method=request.method;
  const allowedAdmin=await isAdmin(request,env,ctx);
  if(method==='GET'&&path==='/styles.css')return new Response(CSS,{headers:{...headers,'Content-Type':'text/css;charset=utf-8'}});
  if(method==='GET'&&path==='/app.js')return new Response(CLIENT_JS,{headers:{...headers,'Content-Type':'text/javascript;charset=utf-8'}});
  if(method==='GET'&&(path==='/'||/^\/lista\/[a-f0-9-]+$/i.test(path)))return new Response(PAGE,{headers:{...headers,'Content-Type':'text/html;charset=utf-8'}});
  if(path==='/admin'&&method==='GET'){
   admin(allowedAdmin);return new Response(PAGE,{headers:{...headers,'Content-Type':'text/html;charset=utf-8'}});
  }
  if(path==='/api/me'&&method==='GET')return json({is_admin:allowedAdmin});
  if(!path.startsWith('/api/'))throw new HttpError(404,'Página no encontrada.');
  if(!env.DB||!env.ADMIN_EMAIL||!env.CUSTOMER_LINK_SECRET||!env.ACCESS_AUD)throw new HttpError(503,'El portal todavía no está configurado.');
  if(!['GET','HEAD'].includes(method)&&request.headers.get('Origin')!==url.origin)throw new HttpError(403,'Solicitud de otro sitio no permitida.');
  if(path.startsWith('/api/admin/'))admin(allowedAdmin);
  if(path==='/api/health'&&method==='GET'){await env.DB.prepare('SELECT id FROM shopping_lists LIMIT 1').first();return json({ready:true,environment:env.ENVIRONMENT||'unconfigured'});}
  if((path==='/api/lists'||path==='/api/admin/lists')&&method==='POST'){
   const body=await bodyJSON(request),name=text(body.customer_name,100,'el nombre',true);
   if(!allowedAdmin)await limit(env,'create:'+(request.headers.get('cf-connecting-ip')||'shared'),10);
   const id=crypto.randomUUID(),now=new Date().toISOString();await env.DB.prepare('INSERT INTO shopping_lists(id,customer_name,created_at,updated_at) VALUES(?,?,?,?)').bind(id,name,now,now).run();
   return json({id,customer_name:name,share_url:await shareUrl(request,env,id)},201);
  }
  if(path==='/api/admin/lists'&&method==='GET'){
   const rows=await env.DB.prepare('SELECT l.*,COUNT(CASE WHEN i.removed=0 THEN 1 END) AS item_count,COUNT(CASE WHEN i.removed=0 AND i.purchased=1 THEN 1 END) AS purchased_count FROM shopping_lists l LEFT JOIN shopping_items i ON i.list_id=l.id GROUP BY l.id ORDER BY l.updated_at DESC,l.id').all();return json({lists:rows.results});
  }
  let m=path.match(/^\/api\/admin\/lists\/([a-f0-9-]+)$/i);
  if(m&&method==='GET')return json({...await getList(env,m[1],true),share_url:await shareUrl(request,env,m[1])});
  m=path.match(/^\/api\/admin\/items\/([a-f0-9-]+)$/i);
  if(m&&method==='PATCH'){
   const body=await bodyJSON(request),rev=revision(body),now=new Date().toISOString();if(typeof body.purchased!=='boolean')throw new HttpError(400,'Indicá si el artículo está comprado.');
   const row=await env.DB.prepare('SELECT list_id FROM shopping_items WHERE id=?').bind(m[1]).first();if(!row)conflict();
   const statement=env.DB.prepare('UPDATE shopping_items SET purchased=?,purchased_at=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=? AND removed=0').bind(body.purchased?1:0,body.purchased?now:null,now,m[1],rev);
   const result=await change(env,statement,row.list_id);if(!result.meta?.changes)conflict();return json({ok:true});
  }
  m=path.match(/^\/api\/lists\/([a-f0-9-]+)(?:\/items(?:\/([a-f0-9-]+))?)?$/i);
  if(m){
   const id=m[1],itemId=m[2];await customer(request,env,id);
   if(method==='GET'&&path==='/api/lists/'+id)return json(await getList(env,id));
   if(method!=='GET')await limit(env,'write:'+id,400,3600);
   if(method==='POST'&&path==='/api/lists/'+id+'/items'){
    const input=itemInput(await bodyJSON(request)),now=new Date().toISOString();
    const statement=env.DB.prepare('INSERT INTO shopping_items(id,list_id,name,quantity,details,product_url,notes,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM shopping_items WHERE list_id=? AND removed=0)<200').bind(crypto.randomUUID(),id,input.name,input.quantity,input.details,input.product_url,input.notes,now,now,id);
    const r=await change(env,statement,id);if(!r.meta?.changes)throw new HttpError(400,'La lista ya tiene 200 artículos.');return json({ok:true},201);
   }
   if(itemId&&['PATCH','DELETE'].includes(method)){
    const body=await bodyJSON(request),rev=revision(body),now=new Date().toISOString();let r;
    if(method==='PATCH'){const input=itemInput(body);r=await env.DB.prepare('UPDATE shopping_items SET name=?,quantity=?,details=?,product_url=?,notes=?,updated_at=?,revision=revision+1 WHERE id=? AND list_id=? AND purchased=0 AND removed=0 AND revision=?').bind(input.name,input.quantity,input.details,input.product_url,input.notes,now,itemId,id,rev);}
    else r=await env.DB.prepare('UPDATE shopping_items SET removed=1,updated_at=?,revision=revision+1 WHERE id=? AND list_id=? AND purchased=0 AND removed=0 AND revision=?').bind(now,itemId,id,rev);
    const result=await change(env,r,id);if(!result.meta?.changes)conflict();return json({ok:true});
   }
  }
  throw new HttpError(404,'Página no encontrada.');
 }catch(error){if(error instanceof HttpError)return json({error:error.message},error.status);console.error('Portal request failed:',error.name);return json({error:'No pudimos guardar o cargar la lista. Volvé a intentar; los cambios no se dan por guardados hasta confirmarse.'},500);}
}};
