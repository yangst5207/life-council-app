// Placeholder module so Task 1's static shell loads before the application core is built in Task 6.
const root = document.getElementById('app');
if (root) {
  root.innerHTML = '<main id="main" class="boot-screen"><div class="boot-mark" aria-hidden="true">智</div><p class="boot-title">人生选择智囊团</p><p class="boot-hint">应用正在搭建中…</p></main>';
}
