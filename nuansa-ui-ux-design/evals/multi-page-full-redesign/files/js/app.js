function openModal(id) { document.getElementById(id).style.display = 'block'; }
function closeModal(id) { document.getElementById(id).style.display = 'none'; }
function showTab(group, name) {
  document.querySelectorAll('[data-group="' + group + '"]').forEach(function (el) { el.classList.toggle('on', el.dataset.name === name); });
}
function hapus(link) { if (confirm('Yakin hapus data ini?')) { location.href = link; } return false; }
