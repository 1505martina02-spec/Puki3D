(function(){
'use strict';
const config={client:'407600969719-fkf1m92bhe413rbnq7u1u7dai59ncfun.apps.googleusercontent.com',appId:'407600969719',key:'AIzaSyDJclF08I9RN0Y41GR85-N-WsrSbwnYRPY'};
const names=['Productos','Vendidos','Ajustes'];
const headers=[
 ['ID','Nombre','Gramos netos','Min impresión','Min mano de obra','Extras CLP','Mercado desde CLP','Mercado hasta CLP','Merma propia %'],
 ['ID','Producto ID','Producto','Fecha','Cantidad','Precio unitario CLP','Descuento %','Merma %','Costo unitario CLP','Comisión %','Cliente','Nota','Ingreso CLP','Costo total CLP','Comisión CLP','Utilidad CLP'],
 ['Parámetro','Valor']
];
const keys=['fil','waste','printer','life','watts','kwh','maint','hour','pack','fail','fee','minMargin','targetMargin'];
const scope='https://www.googleapis.com/auth/drive.file';
const ranges=['Productos!A:I','Vendidos!A:P','Ajustes!A:B'];
const storeKey='puki3d-linked-sheet-v1';
let fallbackPanel;let accessToken='',expires=0,fileId='',callbacks,overlay,message,connect,tokenClient,started=false,pickerReady=false,authReady=false;
try{fileId=localStorage.getItem(storeKey)||'';}catch{}
const n=(v,max=1e12)=>Number.isFinite(Number(v))?Math.max(0,Math.min(max,Number(v))):0;
const t=v=>String(v??'').slice(0,1000);
function date(v){if(typeof v==='number')return new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000).toISOString().slice(0,10);const d=t(v);if(/^\d{4}-\d\d-\d\d$/.test(d))return d;const m=d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):d;}
function show(msg){if(!overlay)return;overlay.hidden=false;message.textContent=msg||'Inicia sesión con Google y selecciona tu hoja de Puki 3D.';connect.disabled=!authReady;if(fallbackPanel)fallbackPanel.hidden=true;}
function error(msg){show(msg);}
function hide(){overlay.hidden=true;}
function remember(id){fileId=id;try{localStorage.setItem(storeKey,id);}catch{}}
function loadScript(src){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.async=true;s.onload=resolve;s.onerror=()=>reject(Error('No se pudo cargar Google. Comprueba la conexión.'));document.head.append(s);});}
async function call(path,opts={}){
 if(!accessToken||Date.now()>=expires){show('Tu sesión de Google venció. Vuelve a conectar para continuar.');throw Error('La sesión de Google venció.');}
 const resp=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(fileId)+path,{...opts,headers:{'Authorization':'Bearer '+accessToken,'Content-Type':'application/json',...(opts.headers||{})},cache:'no-store'});
 const json=await resp.json();
 if(!resp.ok){if(resp.status===401){accessToken='';show('Vuelve a conectar tu cuenta de Google.');}throw Object.assign(Error(json.error?.message||'Google Sheets no respondió.'),{status:resp.status});}
 return json;
}
async function raw(){
 if(!fileId)throw Error('Selecciona la hoja de Puki 3D.');
 const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER'});for(let r of ranges)query.append('ranges',r);
 const data=await call('/values:batchGet?'+query);
 if(data.valueRanges?.length!==3)throw Error('La hoja elegida no tiene las tres pestañas de Puki 3D.');
 const rows=data.valueRanges.map((v,i)=>{const matrix=v.values||[];if(JSON.stringify(matrix[0])!==JSON.stringify(headers[i]))throw Error('Los encabezados de '+names[i]+' no coinciden con Puki 3D. Selecciona la hoja original.');return matrix.slice(1);});
 return rows;
}
async function fingerprint(rows){const data=new TextEncoder().encode(JSON.stringify(rows));const digest=await crypto.subtle.digest('SHA-256',data);return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}
function decode(rows){
 const products=rows[0].filter(r=>r[0]!==''&&r[0]!=null).map(r=>({id:t(r[0]),name:t(r[1]),g:n(r[2]),t:n(r[3]),l:n(r[4]),extra:n(r[5]),lo:n(r[6]),hi:n(r[7]),waste:r[8]===''||r[8]==null?null:n(r[8],100)}));
 const settings={};for(const [k,v] of rows[2])if(keys.includes(k))settings[k]=n(v);
 if(keys.some(k=>!(k in settings)))throw Error('Faltan parámetros en Ajustes. Selecciona la hoja original de Puki 3D.');
 const sales=rows[1].filter(r=>r[0]!==''&&r[0]!=null).map(r=>({id:t(r[0]),productId:t(r[1]),product:t(r[2]),date:date(r[3]),qty:n(r[4]),price:n(r[5]),discount:n(r[6],90),waste:n(r[7],100),cost:n(r[8]),fee:n(r[9],90),client:t(r[10]),note:t(r[11])}));
 return {products,settings,sales};
}
async function getState(){const rows=await raw();return {state:decode(rows),version:await fingerprint(rows)};}
function encode(state){
 if(!state||!Array.isArray(state.products)||!Array.isArray(state.sales)||!state.settings||state.products.length>3000||state.sales.length>20000)throw Error('Datos inválidos o límite excedido.');
 return [
 state.products.map(o=>[t(o.id),t(o.name),n(o.g),n(o.t),n(o.l),n(o.extra),n(o.lo),n(o.hi),o.waste==null?'':n(o.waste,100)]),
 state.sales.map(o=>{const qty=Math.floor(n(o.qty)),price=n(o.price),discount=n(o.discount,90),cost=n(o.cost),fee=n(o.fee,90),revenue=qty*price*(1-discount/100),totalCost=qty*cost,commission=revenue*fee/100;return[t(o.id),t(o.productId),t(o.product),t(o.date),qty,price,discount,n(o.waste,100),cost,fee,t(o.client),t(o.note),revenue,totalCost,commission,revenue-totalCost-commission];}),
 keys.map(k=>[k,n(state.settings[k])])];
}
async function saveState(state,expectedVersion){
 const before=await raw();if(await fingerprint(before)!==expectedVersion)return {ok:false};
 const to=encode(state);
 const meta=await call('?fields=sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))');
 const requests=[];
 for(let i=0;i<names.length;i++){
   const prop=meta.sheets.find(x=>x.properties.title===names[i])?.properties;if(!prop)throw Error('No se encontró '+names[i]);
   const total=Math.max(to[i].length,before[i].length),width=headers[i].length;
   if(!total)continue;
   if(total+1>prop.gridProperties.rowCount)requests.push({appendDimension:{sheetId:prop.sheetId,dimension:'ROWS',length:total+1-prop.gridProperties.rowCount}});
   const rows=to[i].map(row=>({values:row.map(v=>({userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v)}}))}));
   requests.push({updateCells:{range:{sheetId:prop.sheetId,startRowIndex:1,endRowIndex:total+1,startColumnIndex:0,endColumnIndex:width},rows,fields:'userEnteredValue'}});
 }
 if(requests.length)await call(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});
 return {ok:true,version:await fingerprint(await raw())};
}
async function connected(){
 try{await getState();const success=await callbacks.onConnect();if(success){remember(fileId);started=true;hide();return true;}else show('No se pudo sincronizar. Vuelve a conectar Google para continuar.');}catch(e){if(started)show(e.message);else show('No se pudo abrir la hoja: '+e.message);return false;}return false;
}
function fallback(msg,files=[]){
 show(msg);
 if(started)return;
 fallbackPanel.hidden=false;
 const list=fallbackPanel.querySelector('#puki-authorized-list');list.replaceChildren();
 files.forEach(f=>{const b=document.createElement('button');b.type='button';b.className='alt';b.textContent=f.name;b.onclick=()=>connectTo(f.id);list.append(b);});
}
async function connectTo(id){
 const previous=fileId;fileId=id;
 if(!await connected()){fileId=previous;fallback('No se pudo abrir esa hoja. Comprueba que sea la hoja original y que tu cuenta de Google tenga acceso.');}
}
async function listAuthorized(){
 const query=new URLSearchParams({q:"trashed = false and mimeType = 'application/vnd.google-apps.spreadsheet' and name = 'Puki 3D'",fields:'nextPageToken,files(id,name)',pageSize:'100'});
 const resp=await fetch('https://www.googleapis.com/drive/v3/files?'+query,{headers:{Authorization:'Bearer '+accessToken},cache:'no-store'});
 const data=await resp.json();
 if(!resp.ok)throw Error(data.error?.message||'No se pudo buscar tu hoja.');
 return data.files||[];
}
async function discover(){
 show('Buscando la hoja de Puki 3D que ya autorizaste…');connect.disabled=true;
 // On a new device use the same per-file OAuth grant, not the Google Picker developer key.
 if(started&&fileId){await connected();return;}
 let files=[];
 try{files=await listAuthorized();}catch(e){if(fileId&&await connected())return;fallback('No se pudo encontrar tu hoja automáticamente. Pega el enlace de tu hoja de Puki 3D.');return;}
 if(fileId&&files.some(f=>f.id===fileId)){if(await connected())return;}
 if(files.length===1){await connectTo(files[0].id);return;}
 if(files.length>1){fallback('Elige la hoja Puki 3D que utilizas.',files);return;}
 if(fileId&&await connected())return;
 fallback('No encontré una hoja Puki 3D autorizada. Pega su enlace o autorízala desde Chrome.');
}
function parseSheet(v){
 const value=String(v||'').trim();
 if(/^[A-Za-z0-9_-]{20,}$/.test(value))return value;
 try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='docs.google.com')return '';return u.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})(?:\/|$)/)?.[1]||'';}catch{return '';}
}
async function chooseFile(){
 if(!accessToken){show('Primero conecta con Google.');return;}
 try{
 if(!pickerReady){await loadScript('https://apis.google.com/js/api.js');await new Promise((resolve,reject)=>gapi.load('picker',{callback:resolve,onerror:()=>reject(Error('No se pudo abrir el selector.'))}));pickerReady=true;}
 overlay.hidden=true;const view=new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS);view.setMimeTypes('application/vnd.google-apps.spreadsheet');
 new google.picker.PickerBuilder().addView(view).setOAuthToken(accessToken).setDeveloperKey(config.key).setAppId(config.appId).setOrigin(location.origin).setTitle('Selecciona la hoja original de Puki 3D').setCallback(async data=>{
   if(data.action===google.picker.Action.PICKED){await connectTo(data.docs[0].id);}
   else if(data.action===google.picker.Action.CANCEL)fallback('Conexión pendiente. Pega el enlace o utiliza el selector desde Chrome.');
 }).build().setVisible(true);
 }catch(e){fallback('El selector no está disponible. Pega el enlace de la hoja o autorízala desde Chrome.');}
}
function authorize(){connect.disabled=true;message.textContent='Abriendo autorización de Google…';tokenClient.requestAccessToken({prompt:''});}
function init(options){
 callbacks=options;const style=document.createElement('style');style.textContent='#puki-auth[hidden]{display:none!important}#puki-auth{position:fixed;inset:0;z-index:99999;background:radial-gradient(ellipse at top,#e9d8fc,#f6f0fc 70%);display:grid;place-items:center;padding:24px}#puki-auth section{width:min(420px,100%);background:white;padding:28px;border-radius:24px;text-align:center;box-shadow:0 12px 38px #54228d20;border:1px solid #e5daef}#puki-auth img{width:100px;height:100px;border-radius:18px}#puki-auth h1{margin:12px 0 6px}#puki-auth p{font-size:14px;line-height:1.5;color:#6b5282}#puki-auth button{width:100%;margin:12px 0}#puki-auth a{font-size:14px;color:#6027a9}';document.head.append(style);
 overlay=document.createElement('div');overlay.id='puki-auth';overlay.innerHTML='<section><img src="./apple-touch-icon.png" alt="Puki 3D"><h1>Puki 3D</h1><p id="puki-auth-message" role="status">Preparando acceso privado con Google…</p><button id="puki-connect" disabled>Conectar con Google</button><div id="puki-fallback" hidden><div id="puki-authorized-list"></div><label for="puki-sheet-url">Enlace de tu hoja de Google Sheets</label><input id="puki-sheet-url" type="url" placeholder="Pega aquí el enlace"><button id="puki-link-sheet" type="button" class="alt">Abrir hoja autorizada</button><button id="puki-picker" type="button" class="alt">Elegir hoja en Google (Chrome)</button></div><p>Acceso limitado a tu hoja autorizada. Tus datos no se publican en GitHub.</p><a href="https://script.google.com/macros/s/AKfycbyB8y_LcgHp27W8fH6_g9hqgLdjQe98brTdmDEtO4N68_eyCBiITu-TGDIYop2_mxmS/exec">Abrir la versión anterior</a></section>';document.body.append(overlay);
 message=overlay.querySelector('#puki-auth-message');connect=overlay.querySelector('#puki-connect');connect.onclick=authorize;fallbackPanel=overlay.querySelector('#puki-fallback');overlay.querySelector('#puki-picker').onclick=chooseFile;overlay.querySelector('#puki-link-sheet').onclick=()=>{const id=parseSheet(overlay.querySelector('#puki-sheet-url').value);if(id)connectTo(id);else fallback('Pega un enlace válido de Google Sheets.');};
 loadScript('https://accounts.google.com/gsi/client').then(()=>{tokenClient=google.accounts.oauth2.initTokenClient({client_id:config.client,scope,callback:async response=>{if(response.error){show('No se autorizó el acceso. Intenta de nuevo.');return;}accessToken=response.access_token;expires=Date.now()+Math.max(0,(Number(response.expires_in)||3600)-30)*1000;await discover();},error_callback:()=>show('No se pudo abrir Google. Toca Conectar con Google y permite la ventana de inicio de sesión.')});authReady=true;show('Inicia sesión con Google. Encontraremos la hoja de Puki 3D que ya autorizaste.');}).catch(e=>show(e.message));
}
const shopTabs=['Catálogo tienda','Pedidos tienda'];
const shopHeaders=[['Producto ID','Precio público CLP','Publicado','Descripción','Foto HTTPS'],['Pedido ID','Fecha','Estado','Cliente','Correo','Teléfono','Entrega / notas','Items JSON','Total CLP','Notificación','Token solicitud']];
function shopRange(name,range){return '/values/'+encodeURIComponent("'"+name+"'!"+range)}
async function getShop(){
 const qs=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});qs.append('ranges',"'Catálogo tienda'!A:E");qs.append('ranges',"'Pedidos tienda'!A:K");
 const data=await call('/values:batchGet?'+qs);
 return data.valueRanges.map((v,i)=>{const m=v.values||[];if(JSON.stringify(m[0])!==JSON.stringify(shopHeaders[i]))throw Error('Primero instala las hojas de la tienda.');return m.slice(1).map((row,k)=>({row:k+2,values:row})).filter(x=>x.values[0])});
}
async function saveShopProduct(product){
 const [catalog]=await getShop(), id=String(product.id), price=product.price===''?'':Number(product.price), active=Boolean(product.active);
 if((price!==''&&(!Number.isSafeInteger(price)||price<=0||price>10000000))||(active&&price===''))throw Error('Define un precio válido en pesos chilenos.');
 const image=String(product.image||'').trim();if(image&&!((image.length<=1800&&/^https:\/\//i.test(image))||(image.length<=48000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))))throw Error('La imagen no es válida.');
 const values=[[id,price,active,String(product.description||'').slice(0,2000),image]], prior=catalog.find(x=>String(x.values[0])===id);
 if(prior)return call(shopRange(shopTabs[0],'A'+prior.row+':E'+prior.row)+'?valueInputOption=RAW',{method:'PUT',body:JSON.stringify({values})});
 return call(shopRange(shopTabs[0],'A:E')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{method:'POST',body:JSON.stringify({values})});
}
async function markShopOrder(id,status){
 if(!['Confirmado','Cancelado'].includes(status))throw Error('Estado inválido.');
 const [,orders]=await getShop(), order=orders.find(x=>String(x.values[0])===String(id));if(!order)throw Error('No se encontró el pedido.');
 if(order.values[2]===status)return;
 if(order.values[2]!=='Pendiente')throw Error('El pedido ya cambió de estado. Actualiza la lista.');
 return call(shopRange(shopTabs[1],'C'+order.row)+'?valueInputOption=RAW',{method:'PUT',body:JSON.stringify({values:[[status]]})});
}
window.PukiSheets={init,error,getState,saveState,getShop,saveShopProduct,markShopOrder};
})();

