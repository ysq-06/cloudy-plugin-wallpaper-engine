const ID = 'workshop';
const image = /\.(png|jpe?g|gif|webp)$/i;
const video = /\.(mp4|mov|webm|mkv)$/i;
let root = '', library = null, current = '', lastQuery = '', cleared = false;
const get = key => String(cloudy.config.get(key) || '').trim();
const notify = text => cloudy.ui.toast(text);
function number(key, fallback, min, max) {
  const value = cloudy.config.get(key);
  return value == null || value === '' || !Number.isFinite(+value) ? fallback : Math.min(max, Math.max(min, +value));
}
function remember() {
  try { cloudy.storage.set('selection', {id: current, cleared}); }
  catch (_) { notify('本次选择未能保存'); }
}
function candidate(item, filter) {
  const file = item.filePath || '', preview = image.test(item.previewPath) ? item.previewPath : '';
  const pkgPath = item.scenePkgPath || '';
  const mediaKind = item.sceneMediaKind || '';
  const direct = !item.hasScenePkg && /^(video|image|gif|)$/.test(item.type || '');
  if (direct && video.test(file) && (filter === 'all' || filter === 'video')) {
    return {item, kind:'video', path:file, previewPath:preview, label:'视频'};
  }
  if (item.hasScenePkg && pkgPath && filter !== 'preview') {
    if (mediaKind === 'video' && (filter === 'all' || filter === 'video')) {
      return {item, kind:'scene', path:pkgPath, previewPath:preview, label:'场景 · 原生视频'};
    }
    if (mediaKind === 'image' && filter === 'all') {
      return {item, kind:'scene', path:pkgPath, previewPath:preview, label:'场景 · 高清底图'};
    }
    if (filter === 'all' && preview) {
      return {item, kind:'image', path:preview, label:'工坊预览'};
    }
  }
  if (filter === 'video') return null;
  const useFile = direct && image.test(file) && filter !== 'preview' && (filter !== 'gif' || /\.gif$/i.test(file));
  const path = useFile ? file : preview;
  if (!path || (filter === 'gif' && !/\.gif$/i.test(path))) return null;
  return {item, kind:'image', path, label:useFile ? '图片' : '工坊预览'};
}
function refresh(action) {
  const dir = get('workshopDir');
  if (dir !== root) {
    if (root) { cloudy.ui.clearBackdrop(ID); current = ''; cleared = false; remember(); }
    library = null;
    root = dir;
  }
  if (!root) return notify('请先填写 Steam 工坊目录，末级为 431960');
  if (action === 'scan') library = null;
  if (!library) {
    library = cloudy.fs.scanWorkshop(root).slice().sort((a,b) => a.id.length-b.id.length || a.id.localeCompare(b.id));
  }
  const query = get('selectedId').toLowerCase(), filter = get('filter') || 'all';
  const exact = query && library.find(it => it.id === query);
  const matches = exact ? [exact] : library.filter(it => !query || String(it.title || '').toLowerCase().includes(query));
  let list = matches.map(it => candidate(it, filter)).filter(Boolean);
  if (!list.length && exact && filter !== 'all') {
    list = [candidate(exact, 'all')].filter(Boolean);
  }
  if (!list.length) {
    if (!library.length) cloudy.ui.clearBackdrop(ID);
    return notify(!library.length ? '未发现工坊项目，请检查 431960 目录' : '没有可显示的壁纸，请检查筛选条件和预览文件');
  }
  if (action === 'scan') return notify('扫描到 ' + library.length + ' 项，当前可选 ' + list.length + ' 项');
  const n = list.length, pos = list.findIndex(c => c.item.id === current);
  let i = Math.max(0, pos);
  if (action === 'prev') i = pos < 0 ? n-1 : (pos+n-1)%n;
  if (action === 'next') i = (pos+1)%n;
  if (action === 'random') i = pos < 0 ? Math.floor(Math.random()*n) : (pos+1+Math.floor(Math.random()*(n-1)))%n;
  const pick = list[i], scope = get('target');
  // The host replaces the same ID after synchronous validation. Disposing an old handle would clear the new entry.
  cloudy.ui.setBackdrop({id:ID, targets:scope === 'home' || scope === 'nowplaying' ? [scope] : ['home','nowplaying'],
    kind:pick.kind, path:pick.path, previewPath:pick.previewPath || '', fit:get('fit') || 'cover',
    fps:Math.round(number('fps',24,1,30)), opacity:number('opacity',0.88,0.05,1), dim:number('dim',0.25,0,0.9), pauseWhenAudioPaused:false});
  current = pick.item.id;
  cleared = false;
  remember();
  const title = String(pick.item.title || current).replace(/[\x00-\x1f]/g,' ').slice(0,40);
  if (action !== 'startup' || pick.label === '工坊预览') notify((i+1)+'/'+n+' · '+title+' · '+pick.label);
}
function run(action) {
  try {
    if (action === 'clear') {
      cloudy.ui.clearBackdrop(ID);
      cleared = true;
      remember();
      return notify('已恢复默认背景，选择「应用」可恢复壁纸');
    }
    refresh(action);
  } catch (e) { notify(/ffmpeg/i.test(String(e)) ? '视频需要 FFmpeg、Windows 原生解码或有效预览图' : '无法加载，请检查工坊目录和媒体文件，重新扫描后再应用'); }
}
function enable(ctx) {
  const saved = cloudy.storage.get('selection') || {};
  current = saved.id || '';
  cleared = !!saved.cleared;
  const commands = {scan:'重新扫描工坊',apply:'应用当前筛选',next:'下一张',prev:'上一张',random:'随机换一张',clear:'恢复默认背景'};
  Object.keys(commands).forEach(id => {
    ctx.subscriptions.push(cloudy.ui.registerCommand({id,title:'映幕 · '+commands[id]}, () => run(id)));
  });
  ctx.subscriptions.push(cloudy.config.onChange(() => {
    const q = get('selectedId');
    const qChanged = q !== lastQuery;
    lastQuery = q;
    if (!cleared || qChanged || get('workshopDir') !== root) run('config');
  }));
  lastQuery = get('selectedId');
  if (cleared) root = get('workshopDir');
  else if (get('workshopDir')) run('startup');
}
exports.activate = exports.onEnable = enable;
exports.deactivate = exports.onDisable = function () { cloudy.ui.clearBackdrop(ID); library = null; };
