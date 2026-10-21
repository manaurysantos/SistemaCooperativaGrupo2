document.addEventListener('DOMContentLoaded', () => {
  if (!COOPAuth.requireRoles('admin')) return;
  cargarUsuarios();
  document.getElementById('form-usuario').addEventListener('submit', crearUsuario);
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
        <td><input id="name-${u.id_usuario}" value="${esc(u.username)}" disabled></td>
        <td><input id="email-${u.id_usuario}" value="${esc(u.email||'')}" disabled></td>
        <td><select id="rol-${u.id_usuario}" disabled>
          ${['admin','cajero','socio'].map(r=>`<option ${u.rol===r?'selected':''}>${r}</option>`).join('')}
        </select></td>
        <td><select id="estado-${u.id_usuario}" disabled><option ${u.estado==='activo'?'selected':''}>activo</option><option ${u.estado==='inactivo'?'selected':''}>inactivo</option></select></td>
        <td>
          <button type="button" class="btn btn-secondary" id="editar-${u.id_usuario}" onclick="editarUsuario(${u.id_usuario})">Editar</button>
          <button type="button" class="btn btn-primary" id="guardar-${u.id_usuario}" onclick="guardarUsuario(${u.id_usuario})" style="display:none">Guardar cambios</button>
          <button type="button" class="btn btn-secondary" id="cancelar-${u.id_usuario}" onclick="cargarUsuarios()" style="display:none">Cancelar</button>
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

function editarUsuario(id) {
  for (const campo of ['name', 'email', 'rol', 'estado']) {
    document.getElementById(`${campo}-${id}`).disabled = false;
  }
  document.getElementById(`editar-${id}`).style.display = 'none';
  document.getElementById(`guardar-${id}`).style.display = '';
  document.getElementById(`cancelar-${id}`).style.display = '';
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

async function eliminarUsuario(id){
  if(!confirm('¿Eliminar este usuario? Si tiene datos relacionados, cámbialo a inactivo.')) return;
  try{const resultado=await api(`/api/Usuario/${id}`,{method:'DELETE'});mensaje(resultado.mensaje || 'Operación completada.');cargarUsuarios()}
  catch(e){mensaje(e.message,false)}
}

function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
