document.addEventListener('DOMContentLoaded', () => {
  if (!COOPAuth.requireRoles('admin')) return;
  cargarUsuarios();
  document.getElementById('form-usuario').addEventListener('submit', crearUsuario);
  document.getElementById('form-password').addEventListener('submit', cambiarMiPassword);
});

function mensaje(texto, ok=true) {
  const el=document.getElementById('mensaje-usuarios');
  el.textContent=texto; el.className='msg '+(ok?'ok':'err'); el.style.display='block';
  setTimeout(()=>el.style.display='none',4500);
}

async function api(url, options={}) {
  const r=await fetch(url, options);
  const d=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(d.error||'Error en la operación');
  return d;
}

async function cargarUsuarios() {
  try {
    const usuarios=await api('/api/Usuario');
    document.getElementById('tabla-usuarios').innerHTML=usuarios.map(u=>`
      <tr>
        <td>${u.id_usuario}</td>
        <td><input id="name-${u.id_usuario}" value="${esc(u.username)}"></td>
        <td><input id="email-${u.id_usuario}" value="${esc(u.email||'')}"></td>
        <td><select id="rol-${u.id_usuario}">
          ${['admin','cajero','socio'].map(r=>`<option ${u.rol===r?'selected':''}>${r}</option>`).join('')}
        </select></td>
        <td><select id="estado-${u.id_usuario}"><option ${u.estado==='activo'?'selected':''}>activo</option><option ${u.estado==='inactivo'?'selected':''}>inactivo</option></select></td>
        <td>
          <button class="btn btn-primary" onclick="guardarUsuario(${u.id_usuario})">Guardar</button>
          <button class="btn btn-secondary" onclick="cambiarPasswordUsuario(${u.id_usuario})">Clave</button>
          <button class="btn btn-secondary" onclick="eliminarUsuario(${u.id_usuario})">Eliminar</button>
        </td>
      </tr>`).join('');
  } catch(e){mensaje(e.message,false)}
}

async function crearUsuario(e){
  e.preventDefault();
  try{
    await api('/api/Usuario',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      username:document.getElementById('u-username').value.trim(),
      email:document.getElementById('u-email').value.trim()||null,
      password:document.getElementById('u-password').value,
      rol:document.getElementById('u-rol').value
    })});
    e.target.reset(); mensaje('Usuario creado con contraseña protegida por bcrypt.'); cargarUsuarios();
  }catch(err){mensaje(err.message,false)}
}

async function guardarUsuario(id){
  try{
    await api(`/api/Usuario/${id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      username:document.getElementById(`name-${id}`).value.trim(),
      email:document.getElementById(`email-${id}`).value.trim()||null,
      rol:document.getElementById(`rol-${id}`).value,
      estado:document.getElementById(`estado-${id}`).value
    })});
    mensaje('Usuario actualizado.'); cargarUsuarios();
  }catch(e){mensaje(e.message,false)}
}

async function cambiarPasswordUsuario(id){
  const nueva=prompt('Nueva contraseña (mínimo 8 caracteres):');
  if(!nueva) return;
  try{
    await api(`/api/Usuario/${id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:nueva})});
    mensaje('Contraseña del usuario actualizada con bcrypt.');
  }catch(e){mensaje(e.message,false)}
}

async function eliminarUsuario(id){
  if(!confirm('¿Eliminar este usuario? Si tiene datos relacionados, cámbialo a inactivo.')) return;
  try{await api(`/api/Usuario/${id}`,{method:'DELETE'});mensaje('Usuario eliminado.');cargarUsuarios()}
  catch(e){mensaje(e.message,false)}
}

async function cambiarMiPassword(e){
  e.preventDefault();
  const actual=document.getElementById('p-actual').value;
  const nueva=document.getElementById('p-nueva').value;
  const confirmar=document.getElementById('p-confirmar').value;
  if(nueva!==confirmar){mensaje('Las contraseñas nuevas no coinciden.',false);return}
  try{
    await api('/api/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contrasenaActual:actual,nuevaContrasena:nueva})});
    e.target.reset();mensaje('Tu contraseña fue cambiada correctamente.');
  }catch(err){mensaje(err.message,false)}
}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
