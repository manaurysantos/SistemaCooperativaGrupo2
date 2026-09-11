document.addEventListener('DOMContentLoaded', async()=>{
  if(!COOPAuth.requireRoles('socio')) return;
  document.getElementById('bienvenida').textContent=`Bienvenido, ${COOPAuth.usuario()||'socio'}`;
  try{
    const r=await fetch('/api/socio/me'); const d=await r.json(); if(!r.ok) throw new Error(d.error);
    const s=d.socio;
    document.getElementById('contenido').innerHTML=`
      <section class="card2"><h2>Mis datos</h2>${s?`<div class="grid"><div class="item"><b>Nombre</b><br>${esc(s.nombre)} ${esc(s.apellido)}</div><div class="item"><b>DNI</b><br>${esc(s.dni)}</div><div class="item"><b>Estado</b><br>${esc(s.estado)}</div></div>`:'<p>Este usuario todavía no está vinculado a un registro de socio.</p>'}</section>
      <section class="card2"><h2>Mis cuentas de ahorro</h2>${cards(d.cuentas,x=>`Cuenta ${x.numero_cuenta}: RD$ ${Number(x.saldo).toFixed(2)}`)}</section>
      <section class="card2"><h2>Mis aportaciones</h2>${cards(d.aportaciones,x=>`${x.tipo}: RD$ ${Number(x.monto).toFixed(2)} — ${x.estado}`)}</section>
      <section class="card2"><h2>Mis préstamos</h2>${cards(d.prestamos,x=>`Préstamo #${x.id_prestamo}: RD$ ${Number(x.monto).toFixed(2)} — ${x.estado}`)}</section>
      <section class="card2"><h2>Mis pagos</h2>${cards(d.pagos,x=>`Pago #${x.id_pago}: RD$ ${Number(x.monto_pagado).toFixed(2)}`)}</section>`;
  }catch(e){document.getElementById('contenido').innerHTML=`<p>${esc(e.message)}</p>`}
  document.getElementById('form-socio-pass').addEventListener('submit',cambiar);
});
function cards(arr,fn){return arr?.length?`<div class="grid">${arr.map(x=>`<div class="item">${esc(fn(x))}</div>`).join('')}</div>`:'<p>No hay registros.</p>'}
async function cambiar(e){e.preventDefault();const a=sp('sp-actual'),n=sp('sp-nueva'),c=sp('sp-conf'),m=document.getElementById('sp-msg');if(n!==c){m.textContent='Las contraseñas no coinciden.';return}const r=await fetch('/api/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contrasenaActual:a,nuevaContrasena:n})});const d=await r.json();m.textContent=d.message||d.error;if(r.ok)e.target.reset()}
function sp(id){return document.getElementById(id).value}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}