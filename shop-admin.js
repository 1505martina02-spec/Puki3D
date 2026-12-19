// Administración privada de catálogo público y pedidos; usa la sesión Sheets ya autorizada.
(()=>{'use strict';
const $s=id=>document.getElementById(id), make=(tag,text,cl)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cl)el.className=cl;return el};
let records=[],orders=[],working=false;
function say(msg,error=false){const el=$s('shopStatus');el.textContent=msg;el.className='notice'+(error?' error':'');el.hidden=!msg}
function field(label,input){const div=make('div',undefined,'field'),l=make('label',label);l.htmlFor=input.id;div.append(l,input);return div}
function input(id,value,type='text'){const el=make('input');el.id=id;el.type=type;el.value=value??'';return el}
async function photoData(file){
 if(!file||!file.type.startsWith('image/'))throw Error('Selecciona una imagen válida.');
 const url=URL.createObjectURL(file);
 try {
  const pic=new Image();pic.src=url;await pic.decode();
  for(let size=800;size>=240;size=Math.floor(size*.82)){
   const scale=Math.min(1,size/Math.max(pic.naturalWidth,pic.naturalHeight));
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(pic.naturalWidth*scale));canvas.height=Math.max(1,Math.round(pic.naturalHeight*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(pic,0,0,canvas.width,canvas.height);
   for(const quality of [.85,.72,.58,.45]){const encoded=canvas.toDataURL('image/jpeg',quality);if(encoded.length<=48000)return encoded}
  }
  throw Error('No se pudo comprimir la imagen. Selecciona otra foto.');
 }finally{URL.revokeObjectURL(url)}
}
function drawProducts(){const list=$s('shopProducts');list.replaceChildren();if(!state.products.length){list.append(make('p','Agrega productos en la pestaña Productos.','muted'));return}for(const p of state.products){const o=records.find(r=>String(r.values[0])===String(p.id))?.values||[],key='shop-'+p.id,card=make('article',undefined,'shop-card'),head=make('div',undefined,'panel-head');head.append(make('h3',p.name));const badge=make('span',o[2]===true||String(o[2]).toLowerCase()==='true'?'Publicado':'Oculto','shop-badge');head.append(badge);card.append(head);const price=input(key+'-price',o[1],'number');price.min=1;price.step=1;price.placeholder='Precio en CLP';const desc=make('textarea');desc.id=key+'-desc';desc.value=o[3]||'';desc.maxLength=2000;desc.rows=2;desc.placeholder='Descripción para clientes';let imageValue=String(o[4]||'');const image=input(key+'-image','','file');image.accept='image/*';const preview=make('img');preview.alt='Vista previa del producto';preview.style.cssText='display:block;width:100%;max-height:180px;object-fit:contain;border-radius:10px;margin-top:8px;background:#f2eafa';const photoStatus=make('p',undefined,'muted');const remove=make('button','Quitar foto','alt');remove.type='button';let photoBusy=false;function showPhoto(){preview.hidden=!imageValue;preview.style.display=imageValue?'block':'none';if(imageValue)preview.src=imageValue;else preview.removeAttribute('src');remove.hidden=!imageValue}showPhoto();image.onchange=async()=>{if(!image.files?.[0])return;photoBusy=true;saveBtn.disabled=true;image.disabled=true;remove.disabled=true;photoStatus.textContent='Preparando foto…';try{imageValue=await photoData(image.files[0]);showPhoto();photoStatus.textContent='Foto preparada. Guarda la publicación.'}catch(e){photoStatus.textContent=e.message||'No se pudo abrir la foto.'}finally{photoBusy=false;saveBtn.disabled=false;image.disabled=false;remove.disabled=false;image.value=''}};remove.onclick=()=>{imageValue='';showPhoto();photoStatus.textContent='Foto eliminada. Guarda la publicación.'};const photoField=field('Fotografía del producto',image);photoField.append(preview,remove,photoStatus);const visible=input(key+'-visible','','checkbox');visible.checked=o[2]===true||String(o[2]).toLowerCase()==='true';const check=make('label',undefined,'shop-check');check.append(visible,document.createTextNode(' Mostrar en la tienda'));const saveBtn=make('button','Guardar publicación');saveBtn.type='button';saveBtn.onclick=async()=>{saveBtn.disabled=true;try{if(photoBusy)throw Error('Espera a que se prepare la foto.');if(dirty||saving){throw Error('Espera a que se guarden tus cambios de productos.')}await PukiSheets.saveShopProduct({id:p.id,price:price.value,active:visible.checked,description:desc.value,image:imageValue});[records,orders]=await PukiSheets.getShop();badge.textContent=visible.checked?'Publicado':'Oculto';say('Publicación guardada.');}catch(e){say(e.message||'No se pudo guardar.',true)}finally{saveBtn.disabled=false}};card.append(field('Precio público ($)',price),field('Descripción',desc),photoField,check,saveBtn);list.append(card)}}
function lineItems(row){let items;try{items=JSON.parse(row[7])}catch{}return Array.isArray(items)?items:[]}
function saleId(orderId,i){return 'tienda:'+orderId+':'+i}
async function confirmOrder(id){
 if(working)return;if(dirty||saving||conflict){say('Sincroniza tus cambios de gestión antes de confirmar el pedido.',true);return}if(!confirm('¿Confirmas que recibiste el pago de este pedido? Se registrará en Vendidos.'))return;
 working=true;try{
  if(!await load()||dirty||saving||conflict)throw Error('No se pudo recuperar el estado actualizado.');
  const data=await PukiSheets.getShop();orders=data[1];const order=orders.find(r=>String(r.values[0])===id)?.values;if(!order||order[2]!=='Pendiente')throw Error('El pedido ya no está pendiente.');const items=lineItems(order);if(!items.length)throw Error('No se pudieron leer los productos del pedido.');
  const additions=[];for(const [i,item] of items.entries()){
   if(state.sales.some(s=>s.id===saleId(id,i)))continue;
   const p=state.products.find(x=>String(x.id)===String(item.id));if(!p)throw Error('Un producto fue eliminado de la gestión. Registra esta venta manualmente antes de cerrar el pedido.');
   const qty=Number(item.qty),price=Number(item.price);if(!Number.isSafeInteger(qty)||qty<1||!Number.isSafeInteger(price)||price<1)throw Error('Cantidad o precio de pedido inválidos.');
   const c=calc(p);additions.push({id:saleId(id,i),productId:p.id,product:item.name,date:today(),qty,price,discount:0,waste:wasteOf(p),cost:c.adjusted,fee:0,client:String(order[3]),note:'Pedido tienda '+id+' · Pago confirmado manualmente'});
  }
  if(additions.length){state.sales.push(...additions);save();clearTimeout(saveTimer);await flush();if(dirty||saving||conflict)throw Error('No se confirmó la escritura en Vendidos. Sincroniza y vuelve a intentar; no se crearán duplicados.');}
  await PukiSheets.markShopOrder(id,'Confirmado');await loadShop();say('Pedido confirmado y registrado en Vendidos.');renderSales();
 }catch(e){say(e.message||'No se pudo confirmar el pedido.',true)}finally{working=false}
}
async function cancelOrder(id){if(working)return;if(state.sales.some(s=>s.id.startsWith('tienda:'+id+':'))){say('Este pedido tiene ventas registradas. No lo canceles sin revisar Vendidos.',true);return}if(!confirm('¿Cancelar este pedido pendiente?'))return;working=true;try{await PukiSheets.markShopOrder(id,'Cancelado');await loadShop();say('Pedido cancelado.')}catch(e){say(e.message,true)}finally{working=false}}
function drawOrders(){const list=$s('shopOrders');list.replaceChildren();const rows=orders.slice().reverse();if(!rows.length){list.append(make('p','Aún no hay pedidos.','muted'));return}for(const rec of rows){const o=rec.values,card=make('article',undefined,'shop-card'),top=make('div',undefined,'panel-head');top.append(make('h3',String(o[0])),make('span',String(o[2]),'shop-badge'));card.append(top,make('p',String(o[3])+' · '+String(o[4])+' · '+String(o[5]),'muted'));if(o[6])card.append(make('p',String(o[6]),'muted'));for(const item of lineItems(o))card.append(make('p',item.qty+' × '+item.name+' · '+cash(item.price)));card.append(make('strong','Total '+cash(Number(o[8]))));if(o[9]!=='Enviado')card.append(make('p','Notificación por correo pendiente; revisa el pedido aquí.','muted'));if(o[2]==='Pendiente'){const actions=make('div',undefined,'actions'),paid=make('button','Confirmar pago'),cancel=make('button','Cancelar pedido','danger');paid.type=cancel.type='button';paid.onclick=()=>confirmOrder(String(o[0]));cancel.onclick=()=>cancelOrder(String(o[0]));actions.append(paid,cancel);card.append(actions)}list.append(card)}}
async function loadShop(){say('Cargando tienda…');try{[records,orders]=await PukiSheets.getShop();drawProducts();drawOrders();say('')}catch(e){say('La tienda aún no está conectada: '+(e.message||'revisa la instalación.'),true)}}
window.loadShop=loadShop;$s('shopRefresh').onclick=loadShop;
})();
