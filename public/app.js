'use strict';
const $=id=>document.getElementById(id);
const mode=location.pathname==='/admin'?'admin':location.pathname.startsWith('/lista/')?'customer':'home';
const listId=mode==='customer'?location.pathname.split('/')[2]:null;
const token=mode==='customer'?location.hash.slice(1):null;
let selectedId=null,selected=null,directory=[],editing=null,removing=null,busy=false,toastTimer;
const recentKey='el-tramo-portal-recent-v1';
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
function error(message){$('error').textContent=message;$('error').hidden=!message;}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4500);}
function synced(){const time=new Date().toLocaleTimeString('es-CR',{hour:'2-digit',minute:'2-digit'});for(const el of document.querySelectorAll('.sync-label'))el.textContent='Actualizado '+time;}
async function api(path,options={}){
 const control=new AbortController();const timeout=setTimeout(()=>control.abort(),15000);
 try{const response=await fetch(path,{...options,credentials:'same-origin',cache:'no-store',signal:control.signal,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...(mode==='customer'&&token?{Authorization:'Bearer '+token}:{}),...options.headers}});
 let data;try{data=await response.json();}catch{throw new Error('El portal no devolvió una respuesta válida.');}
 if(!response.ok)throw new Error(data.error||'No pudimos completar la acción.');return data;
 }catch(e){if(e.name==='AbortError')throw new Error('La conexión está tardando. Tus cambios no se dan por guardados. Volvé a intentar.');if(e instanceof TypeError)throw new Error('No hay conexión con El Tramo. Revisá internet y volvé a intentar.');throw e;}finally{clearTimeout(timeout);}
}
function recents(){try{const list=JSON.parse(localStorage.getItem(recentKey)||'[]');return Array.isArray(list)?list.filter(x=>typeof x?.name==='string'&&typeof x?.url==='string'&&x.url.startsWith(location.origin+'/lista/')).slice(0,20):[];}catch{return [];}}
function remember(name,url){try{const values=recents().filter(x=>x.url!==url);values.unshift({name,url});localStorage.setItem(recentKey,JSON.stringify(values.slice(0,20)));}catch{/* The shared list remains online even if recent links cannot be stored. */}}
async function copy(text){try{await navigator.clipboard.writeText(text);toast('Enlace copiado.');}catch{error('No se pudo copiar automáticamente. Copiá el enlace desde la barra de direcciones de la lista.');}}
function stat(target,values){target.replaceChildren();for(const[label,value]of values){const c=node('div','stat');c.append(node('strong','',String(value)),node('span','',label));target.append(c);}}
function counts(items){const active=items.filter(x=>!x.removed);return{total:active.length,bought:active.filter(x=>x.purchased).length,pending:active.filter(x=>!x.purchased).length};}
function blankForm(){editing=null;$('item-form').reset();$('item-quantity').value='1';$('item-form-title').textContent='Agregar un artículo';$('item-submit').textContent='Agregar a mi lista';$('cancel-edit').hidden=true;}
function editItem(item){editing=item;for(const[id,key]of [['item-name','name'],['item-quantity','quantity'],['item-details','details'],['item-url','product_url'],['item-notes','notes']])$(id).value=item[key];$('item-form-title').textContent='Editar artículo';$('item-submit').textContent='Guardar cambios';$('cancel-edit').hidden=false;$('item-name').focus();}
function itemCard(item,adminView){
 const card=node('article','item-card'+(item.purchased?' bought':'')+(item.removed?' removed':''));
 const top=node('div','item-top'),info=node('div','item-info'),title=node('h3','',item.name);info.append(title);
 const status=node('span','badge '+(item.removed?'retired':item.purchased?'done':'pending'),item.removed?'Retirado':item.purchased?'Comprado':'Por comprar');
 const meta=node('p','item-meta','Cantidad: '+item.quantity+(item.details?' · '+item.details:''));info.append(meta);
 if(item.notes)info.append(node('p','item-notes',item.notes));
 if(item.product_url){const link=node('a','product-link','Ver producto');link.href=item.product_url;link.target='_blank';link.rel='noopener noreferrer';info.append(link);}
 top.append(info,status);card.append(top);
 if(item.purchased_at)card.append(node('p','note','Comprado el '+new Date(item.purchased_at).toLocaleDateString('es-CR')));
 if(adminView&&!item.removed){
  const label=node('label','check-label');const input=document.createElement('input');input.type='checkbox';input.checked=!!item.purchased;input.setAttribute('aria-label','Marcar '+item.name+' como comprado');
  input.addEventListener('change',async()=>{input.disabled=true;error('');try{await api('/api/admin/items/'+item.id,{method:'PATCH',body:JSON.stringify({purchased:input.checked,revision:item.revision})});toast(input.checked?'Artículo marcado como comprado.':'Artículo marcado como pendiente.');await refreshAdmin();}catch(e){input.checked=!!item.purchased;error(e.message);}finally{input.disabled=false;}});
  label.append(input,node('span','',item.purchased?'Ya se compró':'Marcar como comprado'));card.append(label);
 }else if(!adminView&&!item.purchased&&!item.removed){
  const actions=node('div','item-actions'),edit=node('button','text-button','Editar'),remove=node('button','text-button remove','Quitar');
  edit.type='button';remove.type='button';edit.addEventListener('click',()=>editItem(item));remove.addEventListener('click',()=>{removing=item;$('remove-description').textContent=item.name;$('remove-dialog').returnValue='';$('remove-dialog').showModal();});actions.append(edit,remove);card.append(actions);
 }
 return card;
}
function renderItems(target,items,adminView=false){target.replaceChildren();if(!items.length){target.append(node('div','empty',adminView?'No hay artículos en este filtro.':'Tu lista todavía está vacía. Agregá tu primer artículo.'));return;}for(const item of items)target.append(itemCard(item,adminView));}
async function refreshCustomer(){
 const data=await api('/api/lists/'+listId);selected=data;$('customer-title').textContent='La lista de '+data.customer_name;
 remember(data.customer_name,location.href);const n=counts(data.items);stat($('customer-stats'),[['Artículos',n.total],['Por comprar',n.pending],['Comprados',n.bought]]);
 $('customer-count').textContent=n.total+' artículos';renderItems($('customer-items'),data.items);$('item-submit').disabled=false;synced();
}
function renderDirectory(){
 const query=$('search-client').value.trim().toLocaleLowerCase('es');$('admin-lists').replaceChildren();
 const lists=directory.filter(x=>x.customer_name.toLocaleLowerCase('es').includes(query));
 if(!lists.length)$('admin-lists').append(node('p','empty',directory.length?'No hay coincidencias.':'Todavía no hay listas de clientes.'));
 for(const list of lists){const button=node('button','client-button'+(list.id===selectedId?' selected':''));button.type='button';button.setAttribute('aria-pressed',String(list.id===selectedId));button.append(node('strong','',list.customer_name),node('span','',list.purchased_count+' de '+list.item_count+' comprados'));button.addEventListener('click',async()=>{selectedId=list.id;renderDirectory();try{await refreshSelected();}catch(e){error(e.message);}});$('admin-lists').append(button);}
}
function renderAdminItems(){
 if(!selected)return;const filter=$('status-filter').value;
 const items=selected.items.filter(x=>filter==='removed'?x.removed:!x.removed&&(filter==='active'||filter==='purchased'&&x.purchased||filter==='pending'&&!x.purchased));
 renderItems($('admin-items'),items,true);
}
async function refreshSelected(){
 if(!selectedId)return;const id=selectedId;const data=await api('/api/admin/lists/'+id);if(id!==selectedId)return;
 selected=data;$('admin-list-name').textContent=data.customer_name;$('copy-admin-link').hidden=false;$('admin-filters').hidden=false;renderAdminItems();synced();
}
async function refreshAdmin(){
 const data=await api('/api/admin/lists');directory=data.lists;
 const total=directory.reduce((s,x)=>s+x.item_count,0),bought=directory.reduce((s,x)=>s+x.purchased_count,0);
 stat($('admin-stats'),[['Clientes / listas',directory.length],['Por comprar',total-bought],['Comprados',bought]]);
 if(!selectedId&&directory.length)selectedId=directory[0].id;renderDirectory();await refreshSelected();synced();
}
$('create-form').addEventListener('submit',async e=>{e.preventDefault();const b=$('create-submit');b.disabled=true;error('');try{const data=await api('/api/lists',{method:'POST',body:JSON.stringify({customer_name:$('customer-name').value})});remember(data.customer_name,data.share_url);location.assign(data.share_url);}catch(err){error(err.message);b.disabled=false;}});
$('item-form').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;error('');$('item-submit').disabled=true;
 const data={name:$('item-name').value,quantity:Number($('item-quantity').value),details:$('item-details').value,product_url:$('item-url').value,notes:$('item-notes').value};
 if(editing)data.revision=editing.revision;
 try{await api('/api/lists/'+listId+'/items'+(editing?'/'+editing.id:''),{method:editing?'PATCH':'POST',body:JSON.stringify(data)});blankForm();await refreshCustomer();toast('Artículo guardado en tu lista.');}catch(err){error(err.message);}finally{busy=false;$('item-submit').disabled=false;}
});
$('cancel-edit').addEventListener('click',blankForm);
$('copy-customer-link').addEventListener('click',()=>copy(location.href));
$('copy-admin-link').addEventListener('click',()=>{if(selected)copy(selected.share_url);});
$('search-client').addEventListener('input',renderDirectory);
$('status-filter').addEventListener('change',renderAdminItems);
$('remove-dialog').addEventListener('close',async()=>{if($('remove-dialog').returnValue!=='remove'||!removing)return;const item=removing;removing=null;try{await api('/api/lists/'+listId+'/items/'+item.id,{method:'DELETE',body:JSON.stringify({revision:item.revision})});if(editing?.id===item.id)blankForm();await refreshCustomer();toast('Artículo retirado de tu lista.');}catch(e){error(e.message);}});
$('new-admin-list').addEventListener('click',()=>{$('admin-create-form').reset();$('admin-create-dialog').showModal();$('admin-customer-name').focus();});
$('cancel-admin-create').addEventListener('click',()=>$('admin-create-dialog').close());
$('admin-create-form').addEventListener('submit',async e=>{e.preventDefault();const button=$('admin-create-submit');button.disabled=true;try{const data=await api('/api/admin/lists',{method:'POST',body:JSON.stringify({customer_name:$('admin-customer-name').value})});selectedId=data.id;$('admin-create-dialog').close();await refreshAdmin();toast('Lista creada. Copiá su enlace para compartirlo.');}catch(err){error(err.message);}finally{button.disabled=false;}});
for(const b of document.querySelectorAll('.refresh'))b.addEventListener('click',async()=>{b.disabled=true;error('');try{if(mode==='admin')await refreshAdmin();else await refreshCustomer();}catch(e){error(e.message);}finally{b.disabled=false;}});
$(mode).hidden=false;
async function start(){
 try{
  if(mode==='home'){const links=recents();if(links.length){$('recent-panel').hidden=false;for(const recent of links){const a=node('a','recent-link',recent.name);a.href=recent.url;$('recent-lists').append(a);}}}
  if(mode==='customer'){if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token))throw new Error('Falta el enlace completo de tu lista. Abrí el enlace que guardaste o que te compartió El Tramo.');await refreshCustomer();}
  if(mode==='admin')await refreshAdmin();
 }catch(e){error(e.message);}
}
start();
setInterval(async()=>{if(document.hidden||busy||mode==='home')return;try{if(mode==='admin')await refreshAdmin();else if(token)await refreshCustomer();}catch(e){error(e.message);}},20000);
