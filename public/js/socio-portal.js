document.addEventListener('DOMContentLoaded', async()=>{
  if(!COOPAuth.requireRoles('socio')) return;
  document.getElementById('bienvenida').textContent=`Bienvenido, ${COOPAuth.usuario()||'socio'}`;
  try{
    const r=await fetch('/api/socio/me'); const d=await r.json(); if(!r.ok) throw new Error(d.error);
    const s=d.socio;
    const campos = [['Nombre','nombre'],['Apellido','apellido'],['DNI','dni'],['Correo','email'],['Teléfono','telefono'],['Dirección','direccion'],['Fecha de ingreso','fecha_ingreso'],['Estado','estado'],['Número de socio','id_socio']];
    document.getElementById('contenido').innerHTML=`
      <section class="card2"><h2>Mis datos</h2>${s?`<div class="grid">${campos.map(([titulo,campo])=>`<div class="item"><b>${titulo}</b><br>${esc(s[campo] == null ? '—' : campo === 'fecha_ingreso' ? String(s[campo]).slice(0,10) : s[campo])}</div>`).join('')}</div>`:'<p>Esta cuenta todavía no está vinculada a un registro de socio. Contacte al administrador.</p>'}</section>
      <section class="card2"><h2>Mis cuentas de ahorro</h2>${cards(d.cuentas,x=>`Cuenta ${x.numero_cuenta}: RD$ ${Number(x.saldo).toFixed(2)}`)}</section>
      <section class="card2"><h2>Mis aportaciones</h2>${cards(d.aportaciones,x=>`${x.tipo}: RD$ ${Number(x.monto).toFixed(2)} — ${x.estado}`)}</section>
      <section class="card2"><h2>Mis préstamos</h2>${cards(d.prestamos,x=>`Préstamo #${x.id_prestamo}: RD$ ${Number(x.monto).toFixed(2)} — ${x.estado}`)}</section>
      <section class="card2"><h2>Mis pagos</h2>${cards(d.pagos,x=>`Pago #${x.id_pago}: RD$ ${Number(x.monto_pagado).toFixed(2)}`)}</section>`;
  }catch(e){document.getElementById('contenido').innerHTML=`<p>${esc(e.message)}</p>`}
  document.getElementById('form-socio-pass').addEventListener('submit',cambiar);
  document.getElementById('sp-enviar-codigo').addEventListener('click',enviarCodigoSocio);
});
function cards(arr,fn){return arr?.length?`<div class="grid">${arr.map(x=>`<div class="item">${esc(fn(x))}</div>`).join('')}</div>`:'<p>No hay registros.</p>'}
async function enviarCodigoSocio() {
  const m=document.getElementById('sp-msg');
  if(!sp('sp-actual') || sp('sp-nueva').length<8 || sp('sp-nueva')!==sp('sp-conf')) {m.textContent='Complete la contraseña actual y confirme una nueva de al menos 8 caracteres.';return;}
  const boton=document.getElementById('sp-enviar-codigo'); boton.disabled=true;
  try {const r=await fetch('/api/auth/change-password/request-code',{method:'POST'});const d=await r.json();m.textContent=d.message||d.error;if(r.ok)document.getElementById('sp-codigo-box').hidden=false;}
  catch(e){m.textContent='No se pudo conectar con el servidor.';} finally {boton.disabled=false;}
}
async function cambiar(e) {
  e.preventDefault();
  const a=sp('sp-actual'),n=sp('sp-nueva'),c=sp('sp-conf'),codigo=sp('sp-codigo').trim(),m=document.getElementById('sp-msg');
  if(!a || n.length<8 || n!==c){m.textContent='Verifique las contraseñas (mínimo 8 caracteres).';return;}
  if(!/^\d{6}$/.test(codigo)){m.textContent='Introduzca el código de 6 dígitos enviado al correo.';return;}
  try {const r=await fetch('/api/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contrasenaActual:a,nuevaContrasena:n,codigo})});const d=await r.json();m.textContent=d.message||d.error;if(r.ok){e.target.reset();document.getElementById('sp-codigo-box').hidden=true;}}
  catch(e){m.textContent='No se pudo conectar con el servidor.';}
}
function sp(id){return document.getElementById(id).value}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}