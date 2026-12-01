// capturar.js - cole no console do navegador (F12) com a tela aberta.
// Baixa <titulo-da-pagina>.html autocontido: DOM renderizado + CSS embutido, sem scripts.
// Salve o arquivo em <feature>/v1/<nome-da-tela>.html. Sem dependências, nada sai do navegador.
(async () => {
  const PREFIXO = '[capturar]';
  const clone = document.documentElement.cloneNode(true);

  // canvas (gráficos) viram imagem, já que o clone de um <canvas> sai em branco
  const canvasOrig = [...document.querySelectorAll('canvas')];
  const canvasClone = [...clone.querySelectorAll('canvas')];
  canvasOrig.forEach((c, i) => {
    const alvo = canvasClone[i];
    if (!alvo) return;
    try {
      const img = document.createElement('img');
      img.src = c.toDataURL('image/png');
      img.width = c.clientWidth || c.width;
      img.height = c.clientHeight || c.height;
      img.className = c.className;
      if (c.id) img.id = c.id;
      img.style.cssText = c.style.cssText;
      alvo.replaceWith(img);
    } catch (e) {
      console.warn(PREFIXO, 'canvas não exportável (origem cruzada):', c.id || c.className);
    }
  });

  // imagens: mesma origem vira data URI, outra origem sai
  const paraDataUri = (blob) => new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = erro;
    r.readAsDataURL(blob);
  });
  for (const img of [...clone.querySelectorAll('img')]) {
    const src = img.getAttribute('src');
    if (!src || src.startsWith('data:')) continue;
    const url = new URL(src, location.href);
    img.removeAttribute('srcset');
    if (url.origin !== location.origin) {
      img.remove();
      continue;
    }
    try {
      const resp = await fetch(url, { credentials: 'include' });
      img.setAttribute('src', await paraDataUri(await resp.blob()));
    } catch (e) {
      console.warn(PREFIXO, 'imagem não lida:', url.href);
      img.remove();
    }
  }

  // CSS: todas as regras, na ordem do documento. Folha de outra origem que o CSSOM não deixa ler
  // é baixada por CORS (Google Fonts e CDNs costumam liberar). Fontes e imagens citadas em url()
  // viram data URI, resolvidas em relação à folha de onde vieram.
  const dataUris = new Map();
  const baixarDataUri = async (url) => {
    if (!dataUris.has(url)) {
      dataUris.set(url, (async () => {
        const mesma = new URL(url).origin === location.origin;
        const resp = await fetch(url, mesma ? { credentials: 'include' } : { mode: 'cors', credentials: 'omit' });
        if (!resp.ok) throw new Error(String(resp.status));
        return paraDataUri(await resp.blob());
      })());
    }
    return dataUris.get(url);
  };
  const embutirUrls = async (css, base) => {
    const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
    const alvos = new Set();
    for (const m of css.matchAll(re)) {
      const bruto = m[2].trim();
      if (!bruto.startsWith('data:') && !bruto.startsWith('#')) alvos.add(bruto);
    }
    const troca = new Map();
    for (const bruto of alvos) {
      const absoluto = new URL(bruto, base).href;
      try {
        troca.set(bruto, await baixarDataUri(absoluto));
      } catch (e) {
        console.warn(PREFIXO, 'recurso do CSS não lido:', absoluto);
        troca.set(bruto, absoluto);
      }
    }
    return css.replace(re, (todo, aspas, bruto) => {
      const novo = troca.get(bruto.trim());
      return novo ? `url("${novo}")` : todo;
    });
  };
  const lerFolha = async (sheet) => {
    const base = sheet.href || location.href;
    let lista;
    try {
      lista = sheet.cssRules;
    } catch (e) {
      lista = null;
    }
    if (!lista) {
      if (!sheet.href) return '';
      try {
        const resp = await fetch(sheet.href, { mode: 'cors', credentials: 'omit' });
        if (!resp.ok) throw new Error(String(resp.status));
        return embutirUrls(await resp.text(), sheet.href);
      } catch (e) {
        console.warn(PREFIXO, 'folha de estilo não lida (origem cruzada):', sheet.href);
        return '';
      }
    }
    const partes = [];
    for (const r of lista) {
      if (r instanceof CSSImportRule && r.styleSheet) partes.push(await lerFolha(r.styleSheet));
      else partes.push(await embutirUrls(r.cssText, base));
    }
    return partes.join('\n');
  };
  const regras = [];
  for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets || [])]) {
    const texto = await lerFolha(sheet);
    if (texto) regras.push(texto);
  }

  clone.querySelectorAll('script, link[rel~="stylesheet"], style, link[rel="preload"], link[rel="modulepreload"]').forEach((el) => el.remove());
  for (const el of clone.querySelectorAll('*')) {
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.name)) el.removeAttribute(a.name);
      else if ((a.name === 'href' || a.name === 'src') && /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
    }
  }
  // valores digitados não vão para o clone; grava como atributo
  const camposOrig = [...document.querySelectorAll('input, textarea, select')];
  const camposClone = [...clone.querySelectorAll('input, textarea, select')];
  camposOrig.forEach((c, i) => {
    const alvo = camposClone[i];
    if (!alvo) return;
    if (c.type === 'checkbox' || c.type === 'radio') alvo.toggleAttribute('checked', c.checked);
    else if (c.tagName === 'TEXTAREA') alvo.textContent = c.value;
    else if (c.tagName === 'SELECT') [...alvo.options].forEach((o, j) => o.toggleAttribute('selected', c.options[j]?.selected));
    else if (c.type !== 'password' && c.type !== 'file') alvo.setAttribute('value', c.value);
  });

  const head = clone.querySelector('head') || clone.insertBefore(document.createElement('head'), clone.firstChild);
  if (!head.querySelector('meta[charset]')) {
    const meta = document.createElement('meta');
    meta.setAttribute('charset', 'utf-8');
    head.prepend(meta);
  }
  const style = document.createElement('style');
  style.setAttribute('data-capturado', location.href);
  style.textContent = '\n' + regras.join('\n') + '\n';
  head.appendChild(style);

  const html = '<!doctype html>\n' + clone.outerHTML;
  const nome = ((document.title || 'tela').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'tela') + '.html';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  console.log(PREFIXO, 'baixado', nome, '-', Math.round(html.length / 1024), 'KB,', regras.length, 'folhas CSS');
})();
