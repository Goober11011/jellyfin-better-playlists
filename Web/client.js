/* Better Playlists - injected into the Jellyfin web client by File Transformation. */
(function () {
  'use strict';
  if (window.__betterPlaylistsLoaded) { return; }
  window.__betterPlaylistsLoaded = true;
  console.log('[BetterPlaylists] loaded');

  var scriptBase = ((document.currentScript && document.currentScript.src) || '').replace(/client\.js.*$/, '');
  var origFetch = window.fetch;
  var XO = XMLHttpRequest.prototype.open;
  var XS = XMLHttpRequest.prototype.send;
  var XH = XMLHttpRequest.prototype.setRequestHeader;

  var style = document.createElement('style');
  style.textContent =
    'dialog.bp-dialog::backdrop{background:rgba(0,0,0,.65)}' +
    'dialog.bp-dialog select{background:#333;color:#fff;border:1px solid #555;padding:.4em;border-radius:4px;margin:.2em .3em .2em 0}' +
    '.bp-floating{position:fixed;right:1em;bottom:6em;z-index:900}';
  document.head.appendChild(style);

  /* ---------- helpers ---------- */
  function api() { return window.ApiClient; }
  function uid() { return api() && api().getCurrentUserId(); }
  function norm(id) { return String(id || '').replace(/-/g, '').toLowerCase(); }
  function errText(e) { return e && e.status ? 'HTTP ' + e.status : String(e); }
  function get(path, params) {
    return api().ajax({ type: 'GET', url: api().getUrl(path, params), dataType: 'json' });
  }

  function makeDialog(title) {
    var d = document.createElement('dialog');
    d.className = 'bp-dialog';
    d.style.cssText = 'background:#202020;color:#fff;border:1px solid #444;border-radius:8px;padding:1.2em;max-width:34em;width:90vw;';
    var h = document.createElement('h2');
    h.textContent = title;
    h.style.margin = '0 0 .6em';
    var body = document.createElement('div');
    d.appendChild(h);
    d.appendChild(body);
    d.addEventListener('close', function () { d.remove(); });
    document.body.appendChild(d);
    d.showModal();
    return { dialog: d, body: body };
  }

  function button(label, onClick, primary) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'padding:.6em 1em;margin:.3em .3em 0 0;border:0;border-radius:4px;cursor:pointer;font-size:1em;color:#fff;' +
      (primary ? 'background:#00a4dc;' : 'background:#444;');
    b.addEventListener('click', onClick);
    return b;
  }

  /* ---------- duplicate check on "add to playlist" ---------- */
  function matchAdd(method, url) {
    if (!method || String(method).toUpperCase() !== 'POST' || !url) { return null; }
    var u;
    try { u = new URL(url, location.href); } catch (e) { return null; }
    var m = /\/Playlists\/([0-9a-fA-F-]{32,36})\/Items\/?$/i.exec(u.pathname);
    if (!m) { return null; }
    var ids = [];
    u.searchParams.forEach(function (v, k) {
      if (k.toLowerCase().replace('[]', '') === 'ids') {
        v.split(',').forEach(function (x) { if (x.trim()) { ids.push(x.trim()); } });
      }
    });
    if (!ids.length) { return null; }
    return { url: u, playlistId: m[1], ids: ids };
  }

  function rewrite(m, ids) {
    var u = new URL(m.url.toString());
    var keys = [];
    u.searchParams.forEach(function (v, k) {
      if (k.toLowerCase().replace('[]', '') === 'ids') { keys.push(k); }
    });
    keys.forEach(function (k) { u.searchParams.delete(k); });
    u.searchParams.set('ids', ids.join(','));
    return u.toString();
  }

  function askDup(names, total) {
    return new Promise(function (resolve) {
      var d = makeDialog('Duplicate songs');
      var done = false;
      function finish(v) {
        if (done) { return; }
        done = true;
        resolve(v);
        d.dialog.close();
      }
      var p = document.createElement('p');
      p.textContent = names.length + ' of ' + total + (total === 1 ? ' song is' : ' songs are') +
        ' already in this playlist:';
      var ul = document.createElement('ul');
      names.slice(0, 8).forEach(function (n) {
        var li = document.createElement('li');
        li.textContent = n;
        ul.appendChild(li);
      });
      if (names.length > 8) {
        var more = document.createElement('li');
        more.textContent = '…and ' + (names.length - 8) + ' more';
        ul.appendChild(more);
      }
      d.body.appendChild(p);
      d.body.appendChild(ul);
      d.body.appendChild(button('Skip duplicates', function () { finish('skip'); }, true));
      d.body.appendChild(button('Add anyway', function () { finish('all'); }));
      d.body.appendChild(button('Cancel', function () { finish('cancel'); }));
      d.dialog.addEventListener('close', function () { finish('cancel'); });
    });
  }

  function decide(m) {
    return get('Playlists/' + m.playlistId + '/Items', { userId: uid() }).then(function (r) {
      var have = {};
      (r.Items || []).forEach(function (i) { have[norm(i.Id)] = i.Name || i.Id; });
      var dupNames = [];
      var fresh = [];
      var seen = {};
      m.ids.forEach(function (id) {
        var k = norm(id);
        if (have[k]) { dupNames.push(have[k]); }
        else if (!seen[k]) { seen[k] = true; fresh.push(id); }
      });
      if (!dupNames.length) { return { ids: m.ids }; }
      return askDup(dupNames, m.ids.length).then(function (choice) {
        if (choice === 'skip') { return fresh.length ? { ids: fresh } : { cancel: true }; }
        if (choice === 'all') { return { ids: m.ids }; }
        return { cancel: true };
      });
    }).catch(function () { return { ids: m.ids }; }); /* never block an add because the check failed */
  }

  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url);
      var method = (init && init.method) || (input && input.method) || 'GET';
      var m = matchAdd(method, url);
      if (m) {
        return decide(m).then(function (r) {
          if (r.cancel) { return new Response(null, { status: 204 }); }
          if (r.ids === m.ids) { return origFetch.call(window, input, init); }
          var newUrl = rewrite(m, r.ids);
          var req = (typeof Request !== 'undefined' && input instanceof Request) ? new Request(newUrl, input) : newUrl;
          return origFetch.call(window, req, init);
        });
      }
    } catch (e) { /* fall through */ }
    return origFetch.apply(this, arguments);
  };

  XMLHttpRequest.prototype.open = function (method, url) {
    this.__bp = null;
    this.__bpHeaders = [];
    try {
      var m = matchAdd(method, String(url));
      if (m) { this.__bp = { m: m, method: method, args: Array.prototype.slice.call(arguments, 2) }; }
    } catch (e) { /* ignore */ }
    return XO.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    if (this.__bp) { this.__bpHeaders.push([k, v]); }
    return XH.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    var x = this;
    var bp = this.__bp;
    if (!bp) { return XS.apply(this, arguments); }
    decide(bp.m).then(function (r) {
      var target = null;
      if (r.cancel) { target = { method: 'GET', url: scriptBase + 'Noop' }; }
      else if (r.ids !== bp.m.ids) { target = { method: bp.method, url: rewrite(bp.m, r.ids) }; }
      if (target) {
        XO.apply(x, [target.method, target.url].concat(bp.args));
        x.__bpHeaders.forEach(function (h) { try { XH.call(x, h[0], h[1]); } catch (e) { /* ignore */ } });
      }
      XS.call(x, target && target.method === 'GET' ? null : body);
    }).catch(function () { XS.call(x, body); });
  };

  /* ---------- share dialog ---------- */
  function openShare(pid) {
    var d = makeDialog('Share playlist');
    var msg = document.createElement('p');
    msg.style.opacity = '.8';
    var list = document.createElement('div');
    var addRow = document.createElement('div');
    addRow.style.marginTop = '.8em';
    d.body.appendChild(list);
    d.body.appendChild(addRow);
    d.body.appendChild(msg);
    d.body.appendChild(button('Close', function () { d.dialog.close(); }));

    var users = [];
    var shares = [];
    function setMsg(t) { msg.textContent = t || ''; }
    function name(id) {
      var u = users.filter(function (x) { return norm(x.id) === norm(id); })[0];
      return u ? u.name : id;
    }
    function save(newList) {
      setMsg('Saving…');
      return api().ajax({
        type: 'POST',
        url: api().getUrl('Playlists/' + pid),
        data: JSON.stringify({ Users: newList }),
        contentType: 'application/json'
      }).then(function () { setMsg('Saved.'); return load(); },
        function (e) { setMsg('Failed (' + errText(e) + '). Only the playlist owner can change sharing.'); });
    }
    function plain() { return shares.map(function (s) { return { UserId: s.UserId, CanEdit: s.CanEdit }; }); }
    function render() {
      list.innerHTML = '';
      addRow.innerHTML = '';
      if (!shares.length) {
        var none = document.createElement('p');
        none.textContent = 'Not shared with anyone yet.';
        list.appendChild(none);
      }
      shares.forEach(function (s) {
        var row = document.createElement('div');
        row.style.margin = '.3em 0';
        var label = document.createElement('span');
        label.textContent = name(s.UserId) + ' ';
        label.style.marginRight = '.5em';
        var sel = document.createElement('select');
        [['edit', 'Can edit'], ['view', 'View only']].forEach(function (o) {
          var op = document.createElement('option');
          op.value = o[0];
          op.textContent = o[1];
          sel.appendChild(op);
        });
        sel.value = s.CanEdit ? 'edit' : 'view';
        sel.addEventListener('change', function () {
          save(plain().map(function (x) {
            return x.UserId === s.UserId ? { UserId: x.UserId, CanEdit: sel.value === 'edit' } : x;
          }));
        });
        row.appendChild(label);
        row.appendChild(sel);
        row.appendChild(button('Remove', function () {
          save(plain().filter(function (x) { return x.UserId !== s.UserId; }));
        }));
        list.appendChild(row);
      });

      var taken = {};
      shares.forEach(function (s) { taken[norm(s.UserId)] = true; });
      var me = norm(uid());
      var avail = users.filter(function (u) { return norm(u.id) !== me && !taken[norm(u.id)]; });
      if (!avail.length) { return; }
      var uSel = document.createElement('select');
      avail.forEach(function (u) {
        var op = document.createElement('option');
        op.value = u.id;
        op.textContent = u.name;
        uSel.appendChild(op);
      });
      var pSel = document.createElement('select');
      [['edit', 'Can edit'], ['view', 'View only']].forEach(function (o) {
        var op = document.createElement('option');
        op.value = o[0];
        op.textContent = o[1];
        pSel.appendChild(op);
      });
      addRow.appendChild(uSel);
      addRow.appendChild(pSel);
      addRow.appendChild(button('Add', function () {
        save(plain().concat([{ UserId: uSel.value, CanEdit: pSel.value === 'edit' }]));
      }, true));
    }
    function loadUsers() {
      function conv(r) { return (r || []).map(function (u) { return { id: u.Id, name: u.Name }; }); }
      /* /Users is admin-only; fall back to the public user list for everyone else */
      return get('Users').then(conv, function () { return get('Users/Public').then(conv); });
    }
    function load() {
      return Promise.all([
        get('Playlists/' + pid),
        users.length ? Promise.resolve(users) : loadUsers()
      ]).then(function (r) {
        shares = (r[0].Shares || []).map(function (s) { return { UserId: s.UserId, CanEdit: !!s.CanEdit }; });
        users = r[1];
        render();
      }, function (e) { setMsg('Could not load sharing info (' + errText(e) + ').'); });
    }
    load();
  }

  /* ---------- share button on playlist pages ---------- */
  var state = { id: null, isPlaylist: false };

  function pageId() {
    var h = location.hash || '';
    var q = h.indexOf('?');
    if (q < 0 || !/details/.test(h.slice(0, q))) { return null; }
    return new URLSearchParams(h.slice(q + 1)).get('id');
  }
  function removeButtons() {
    document.querySelectorAll('.bp-share-btn').forEach(function (b) { b.remove(); });
  }
  function findHost() {
    var hosts = document.querySelectorAll('.mainDetailButtons, .detailButtons');
    for (var i = 0; i < hosts.length; i++) {
      if (hosts[i].offsetParent !== null) { return hosts[i]; }
    }
    return null;
  }
  function place() {
    var host = findHost();
    var btn = document.querySelector('.bp-share-btn');
    if (btn && host && btn.parentNode !== host) { btn.remove(); btn = null; }
    if (btn) { return; }
    var id = state.id;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bp-share-btn';
    btn.title = 'Share playlist';
    btn.style.cssText = 'background:#00a4dc;color:#fff;border:0;border-radius:4px;padding:.55em .9em;margin:.2em;cursor:pointer;font-size:1em;';
    btn.textContent = '👥 Share';
    btn.addEventListener('click', function () { openShare(id); });
    if (host) { host.appendChild(btn); }
    else { btn.classList.add('bp-floating'); document.body.appendChild(btn); }
  }
  function checkPage() {
    var id = pageId();
    if (!id) { removeButtons(); state = { id: null, isPlaylist: false }; return; }
    if (id !== state.id) {
      state = { id: id, isPlaylist: false };
      removeButtons();
      if (!api() || !uid()) { state.id = null; return; }
      get('Users/' + uid() + '/Items/' + id).then(function (item) {
        if (state.id !== id) { return; }
        state.isPlaylist = !!item && item.Type === 'Playlist';
        if (state.isPlaylist) { place(); }
      }, function () { /* ignore */ });
    } else if (state.isPlaylist) {
      place();
    }
  }

  var timer = null;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(checkPage, 250);
  }
  window.addEventListener('hashchange', schedule);
  window.addEventListener('popstate', schedule);
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();
