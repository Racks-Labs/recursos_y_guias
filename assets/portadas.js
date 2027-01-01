/* ==========================================================================
   Racks Academy · Portadas de los recursos
   --------------------------------------------------------------------------
   Portada tipo libro: colección arriba, título en tres alturas con la frase
   clave en naranja, gráfico de progresión, firma del autor entre filetes y
   banda inferior con la promesa.

   Se dibuja en un <canvas> con las fuentes que ya carga racks.css, así que
   el PNG sale con Inter de verdad. Sin dependencias.

   Cada recurso se genera a nombre de un autor: la firma es lo único que
   cambia entre versiones.

   Uso:
     await RacksPortadas.listo();
     RacksPortadas.dibuja(canvas, recurso, 'carlos-adams');
     RacksPortadas.descarga(recurso, 'carlos-adams');

   Todas las medidas salen de W y H, por eso el mismo código sirve para la
   miniatura del índice y para el PNG a doble resolución.
   ========================================================================== */

(function (global) {
  'use strict';

  /* los tokens del sistema en literal: el canvas no entiende var(--…) */
  var T = {
    fondo:   '#121212',
    lomo:    '#171717',
    naranja: '#f5911a',
    titulo:  '#f7f7f7',
    texto:   '#c7c7c7',
    tenue:   '#696969',
    borde:   '#333'
  };

  /* El acento cambia por recurso: lo fija dibuja() antes de pintar nada.
     Es el único color que varía; el resto del sistema se queda igual. */
  var ACENTO = T.naranja;

  function conAlfa(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  var SANS = 'Inter, "Helvetica Neue", Arial, sans-serif';
  var MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

  var LIENZO = { w: 1200, h: 1500 };   /* 4:5, la proporción del modelo */

  var AUTORES = [
    { id: 'carlos-adams', nombre: 'Carlos Adams' },
    { id: 'jaime-racks',  nombre: 'Jaime Racks'  }
  ];

  /* ------------------------------------------------------------------ */
  /* Texto                                                               */
  /* ------------------------------------------------------------------ */

  function anchoTracked(c, texto, tr) {
    var w = 0;
    for (var i = 0; i < texto.length; i++) w += c.measureText(texto[i]).width + tr;
    return w - (texto.length ? tr : 0);
  }

  function dibujaTracked(c, texto, x, y, tr) {
    for (var i = 0; i < texto.length; i++) {
      c.fillText(texto[i], x, y);
      x += c.measureText(texto[i]).width + tr;
    }
  }

  function centraTracked(c, texto, cx, y, tr) {
    dibujaTracked(c, texto, cx - anchoTracked(c, texto, tr) / 2, y, tr);
  }

  /* Encaja un texto en varias líneas, con el cuerpo más grande que quepa. */
  function encajaMulti(c, texto, peso, ideal, anchoMax, min, maxLineas, altoMax) {
    var palabras = texto.split(/\s+/);
    for (var size = ideal; size >= min; size -= 1) {
      c.font = peso + ' ' + size + 'px ' + SANS;
      var lineas = [], actual = '';
      for (var i = 0; i < palabras.length; i++) {
        var prueba = actual ? actual + ' ' + palabras[i] : palabras[i];
        if (c.measureText(prueba).width > anchoMax && actual) { lineas.push(actual); actual = palabras[i]; }
        else actual = prueba;
      }
      if (actual) lineas.push(actual);
      var cabe = lineas.every(function (l) { return c.measureText(l).width <= anchoMax; });
      if (cabe && lineas.length <= maxLineas && (!altoMax || lineas.length * size * 1.06 <= altoMax)) {
        return { size: size, lineas: lineas };
      }
    }
    c.font = peso + ' ' + min + 'px ' + SANS;
    return { size: min, lineas: [texto] };
  }

  /* Encaja una línea en el ancho dado, empezando por el cuerpo ideal. */
  function encaja(c, texto, peso, ideal, anchoMax, min) {
    var size = ideal;
    while (size > min) {
      c.font = peso + ' ' + size + 'px ' + SANS;
      if (c.measureText(texto).width <= anchoMax) break;
      size -= 1;
    }
    c.font = peso + ' ' + size + 'px ' + SANS;
    return size;
  }

  /* «texto con *énfasis*» → [{t:'texto con ', b:false}, {t:'énfasis', b:true}] */
  function trozos(linea) {
    return linea.split('*').map(function (t, i) { return { t: t, b: i % 2 === 1 }; })
                .filter(function (p) { return p.t; });
  }

  function anchoTrozos(c, ps, size) {
    return ps.reduce(function (w, p) {
      c.font = (p.b ? '800 ' : '500 ') + size + 'px ' + SANS;
      return w + c.measureText(p.t).width;
    }, 0);
  }

  function dibujaTrozos(c, ps, x, y, size) {
    ps.forEach(function (p) {
      c.font = (p.b ? '800 ' : '500 ') + size + 'px ' + SANS;
      c.fillText(p.t, x, y);
      x += c.measureText(p.t).width;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Ilustraciones · una por recurso, dibujando lo que se lleva el lector */
  /* ------------------------------------------------------------------ */

  /* Todas reciben un cuadrado (X, Y, S) y la unidad tipográfica U, y pintan
     línea naranja sobre el fondo. Para añadir una: una función más aquí y su
     nombre en portada.grafico dentro de assets/recursos.js. */

  function trazo(c, U, factor) {
    c.strokeStyle = ACENTO;
    c.lineWidth = Math.max(2, U * (factor || 0.15));
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.setLineDash([]);
  }

  function caja(c, x, y, w, h, relleno) {
    c.beginPath(); c.rect(x, y, w, h);
    if (relleno) { c.fillStyle = relleno; c.fill(); } else { c.stroke(); }
  }

  function poli(c, pts, cerrar) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    if (cerrar) c.closePath();
  }

  var GRAFICOS = {};

  /* --- Claude Code: una terminal con skills enchufándose --------------- */
  GRAFICOS.skills = function (c, X, Y, S, U) {
    var tx = X + S * 0.03, ty = Y + S * 0.10, tw = S * 0.60, th = S * 0.76;
    trazo(c, U);

    caja(c, tx, ty, tw, th);                       /* marco de la terminal */
    var barra = ty + S * 0.11;
    c.beginPath(); c.moveTo(tx, barra); c.lineTo(tx + tw, barra); c.stroke();

    c.fillStyle = ACENTO;                       /* semáforo de la barra */
    for (var i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(tx + S * 0.055 + i * S * 0.065, ty + S * 0.055, S * 0.019, 0, Math.PI * 2);
      c.fill();
    }

    /* prompt: el chevron y el cursor */
    poli(c, [[tx + S * 0.07, ty + S * 0.22], [tx + S * 0.13, ty + S * 0.29],
             [tx + S * 0.07, ty + S * 0.36]]);
    c.stroke();
    c.fillStyle = ACENTO;
    c.fillRect(tx + S * 0.17, ty + S * 0.21, S * 0.24, S * 0.055);
    c.fillRect(tx + S * 0.07, ty + S * 0.44, S * 0.30, S * 0.035);
    c.fillRect(tx + S * 0.07, ty + S * 0.52, S * 0.18, S * 0.035);

    /* tres skills acoplándose por la derecha; la última, la que escribes tú */
    var mx = X + S * 0.74, mw = S * 0.24, mh = S * 0.18;
    [0, 1, 2].forEach(function (k) {
      var my = Y + S * 0.14 + k * S * 0.28;
      c.beginPath();
      c.moveTo(tx + tw, my + mh / 2); c.lineTo(mx, my + mh / 2);
      c.stroke();
      if (k < 2) { caja(c, mx, my, mw, mh, ACENTO); }
      else { c.setLineDash([U * 0.34, U * 0.28]); caja(c, mx, my, mw, mh); c.setLineDash([]); }
    });
  };

  /* --- Mods: bloques de videojuego, y uno que añades tú --------------- */
  GRAFICOS.mods = function (c, X, Y, S, U) {
    var cx = X + S * 0.50, base = Y + S * 0.78;
    var a = S * 0.185, alto = S * 0.205;   /* semiancho y altura del cubo */

    function cubo(px, py, discontinuo) {
      trazo(c, U, 0.13);
      if (discontinuo) c.setLineDash([U * 0.34, U * 0.28]);

      poli(c, [[px, py - alto], [px + a, py - alto / 2],
               [px, py], [px - a, py - alto / 2]], true);
      if (!discontinuo) { c.fillStyle = conAlfa(ACENTO, 0.16); c.fill(); }
      c.stroke();

      poli(c, [[px - a, py - alto / 2], [px, py],
               [px, py + alto], [px - a, py + alto / 2]], true);
      c.stroke();
      poli(c, [[px + a, py - alto / 2], [px, py],
               [px, py + alto], [px + a, py + alto / 2]], true);
      c.stroke();
      c.setLineDash([]);
    }

    cubo(cx - a, base);                    /* la pila que ya existe */
    cubo(cx + a, base);
    cubo(cx, base - alto * 1.5);
    cubo(cx, base - alto * 3.2, true);     /* el mod que colocas */

    /* la flecha que baja: lo que tú añades */
    trazo(c, U, 0.13);
    var fy = base - alto * 4.3;
    c.beginPath(); c.moveTo(cx, Y + S * 0.02); c.lineTo(cx, fy); c.stroke();
    poli(c, [[cx - S * 0.045, fy - S * 0.05], [cx, fy], [cx + S * 0.045, fy - S * 0.05]]);
    c.stroke();
  };

  /* --- Apps: un móvil con la app publicada y su enlace ---------------- */
  GRAFICOS.apps = function (c, X, Y, S, U) {
    var pw = S * 0.46, ph = S * 0.86;
    var px = X + S * 0.17, py = Y + S * 0.06;
    trazo(c, U);

    caja(c, px, py, pw, ph);
    c.fillStyle = ACENTO;
    c.fillRect(px + S * 0.145, py + S * 0.035, S * 0.13, S * 0.016);   /* auricular */

    c.fillRect(px + S * 0.05, py + S * 0.10, pw - S * 0.10, S * 0.10); /* cabecera */
    [0, 1, 2].forEach(function (k) {                                    /* contenido */
      c.fillStyle = conAlfa(ACENTO, 0.35);
      c.fillRect(px + S * 0.05, py + S * 0.25 + k * S * 0.09, pw - S * 0.10 - k * S * 0.06, S * 0.045);
    });
    c.fillStyle = ACENTO;
    c.fillRect(px + S * 0.05, py + ph - S * 0.17, pw - S * 0.10, S * 0.075); /* botón */

    /* el globo: publicada y con enlace propio */
    var gx = X + S * 0.80, gy = Y + S * 0.30, gr = S * 0.15;
    trazo(c, U, 0.13);
    c.beginPath(); c.arc(gx, gy, gr, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(gx - gr, gy); c.lineTo(gx + gr, gy); c.stroke();
    c.beginPath(); c.ellipse(gx, gy, gr * 0.45, gr, 0, 0, Math.PI * 2); c.stroke();

    c.beginPath();                                   /* del móvil al globo */
    c.moveTo(px + pw, py + ph * 0.42); c.lineTo(gx - gr - S * 0.03, gy + gr * 0.5);
    c.stroke();
  };

  /* --- Validación: el veredicto, avanzar / esperar / parar ------------ */
  GRAFICOS.validacion = function (c, X, Y, S, U) {
    var bw = S * 0.92, bh = S * 0.22, bx = X + S * 0.04;
    var icono = bh * 0.62;

    [0, 1, 2].forEach(function (k) {
      var by = Y + S * 0.08 + k * (bh + S * 0.11);
      var activo = k === 0;
      trazo(c, U, 0.12);

      if (activo) { caja(c, bx, by, bw, bh, ACENTO); }
      else { c.globalAlpha = 0.55; caja(c, bx, by, bw, bh); c.globalAlpha = 1; }

      var ix = bx + bh * 0.5, iy = by + bh * 0.5;
      c.strokeStyle = activo ? T.fondo : ACENTO;
      c.lineWidth = Math.max(2, U * 0.16);
      c.globalAlpha = activo ? 1 : 0.55;

      if (k === 0) {                                   /* avanzar */
        poli(c, [[ix - icono * 0.34, iy], [ix - icono * 0.06, iy + icono * 0.28],
                 [ix + icono * 0.36, iy - icono * 0.30]]);
        c.stroke();
      } else if (k === 1) {                            /* esperar */
        c.beginPath();
        c.moveTo(ix - icono * 0.16, iy - icono * 0.30); c.lineTo(ix - icono * 0.16, iy + icono * 0.30);
        c.moveTo(ix + icono * 0.16, iy - icono * 0.30); c.lineTo(ix + icono * 0.16, iy + icono * 0.30);
        c.stroke();
      } else {                                          /* parar */
        c.beginPath();
        c.moveTo(ix - icono * 0.28, iy - icono * 0.28); c.lineTo(ix + icono * 0.28, iy + icono * 0.28);
        c.moveTo(ix + icono * 0.28, iy - icono * 0.28); c.lineTo(ix - icono * 0.28, iy + icono * 0.28);
        c.stroke();
      }

      /* la línea que representa el argumento de cada veredicto */
      c.strokeStyle = activo ? T.fondo : ACENTO;
      c.lineWidth = Math.max(2, U * 0.11);
      c.beginPath();
      c.moveTo(bx + bh, by + bh * 0.5);
      c.lineTo(bx + bw - bh * (0.5 + k * 0.9), by + bh * 0.5);
      c.stroke();
      c.globalAlpha = 1;
    });
  };

  /* --- GPU por horas: la tarjeta y el contador ------------------------ */
  GRAFICOS.gpu = function (c, X, Y, S, U) {
    var tx = X + S * 0.02, ty = Y + S * 0.24, tw = S * 0.70, th = S * 0.50;
    trazo(c, U);

    caja(c, tx, ty, tw, th);                       /* la tarjeta */

    [0.26, 0.62].forEach(function (p) {            /* los dos ventiladores */
      var fx = tx + tw * p, fy = ty + th * 0.5, fr = th * 0.28;
      c.beginPath(); c.arc(fx, fy, fr, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.arc(fx, fy, fr * 0.3, 0, Math.PI * 2); c.stroke();
      for (var k = 0; k < 3; k++) {
        var ang = k * Math.PI * 2 / 3;
        c.beginPath();
        c.moveTo(fx + Math.cos(ang) * fr * 0.32, fy + Math.sin(ang) * fr * 0.32);
        c.lineTo(fx + Math.cos(ang) * fr * 0.92, fy + Math.sin(ang) * fr * 0.92);
        c.stroke();
      }
    });

    c.fillStyle = ACENTO;                       /* conector PCIe */
    for (var j = 0; j < 7; j++) {
      c.fillRect(tx + S * 0.06 + j * S * 0.058, ty + th, S * 0.034, S * 0.065);
    }

    /* el contador: se paga por horas */
    var rx = X + S * 0.80, ry = Y + S * 0.17, rr = S * 0.19;
    trazo(c, U, 0.13);
    c.fillStyle = T.fondo;
    c.beginPath(); c.arc(rx, ry, rr, 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath();
    c.moveTo(rx, ry - rr * 0.55); c.lineTo(rx, ry);
    c.lineTo(rx + rr * 0.45, ry + rr * 0.28);
    c.stroke();
  };

  /* --- Modernizar webs: el móvil de antes y el de después -------------- */
  GRAFICOS.webs = function (c, X, Y, S, U) {
    var pw = S * 0.34, ph = S * 0.80, py = Y + S * 0.08;
    var ax = X + S * 0.04, bx = X + S * 0.62;

    /* la web vieja: marco discontinuo, maquetación de tabla, todo apagado */
    trazo(c, U, 0.12);
    c.globalAlpha = 0.55;
    c.setLineDash([U * 0.34, U * 0.28]);
    caja(c, ax, py, pw, ph);
    c.setLineDash([]);
    var gx = ax + S * 0.045, gy = py + S * 0.10, gw = pw - S * 0.09, gh = ph * 0.60;
    caja(c, gx, gy, gw, gh);                                   /* la tabla */
    c.beginPath();
    c.moveTo(gx, gy + gh / 3); c.lineTo(gx + gw, gy + gh / 3);
    c.moveTo(gx, gy + gh * 2 / 3); c.lineTo(gx + gw, gy + gh * 2 / 3);
    c.moveTo(gx + gw * 0.45, gy); c.lineTo(gx + gw * 0.45, gy + gh);
    c.stroke();
    c.fillStyle = ACENTO;                                       /* texto diminuto */
    [0, 1, 2].forEach(function (k) {
      c.fillRect(gx, gy + gh + S * 0.05 + k * S * 0.035, gw * (0.9 - k * 0.2), S * 0.014);
    });
    c.globalAlpha = 1;

    /* la flecha: lo que haces tú */
    trazo(c, U, 0.14);
    var fy = py + ph * 0.5, f0 = ax + pw + S * 0.05, f1 = bx - S * 0.05;
    c.beginPath(); c.moveTo(f0, fy); c.lineTo(f1, fy); c.stroke();
    poli(c, [[f1 - S * 0.05, fy - S * 0.045], [f1, fy], [f1 - S * 0.05, fy + S * 0.045]]);
    c.stroke();

    /* la web nueva: marco firme, cabecera, foto, texto y botón de llamar */
    trazo(c, U, 0.14);
    caja(c, bx, py, pw, ph);
    c.fillStyle = ACENTO;
    c.fillRect(bx + S * 0.11, py + S * 0.03, S * 0.12, S * 0.014);       /* auricular */
    c.fillRect(bx + S * 0.045, py + S * 0.09, pw - S * 0.09, S * 0.075);  /* cabecera */
    c.fillStyle = conAlfa(ACENTO, 0.30);
    c.fillRect(bx + S * 0.045, py + S * 0.20, pw - S * 0.09, S * 0.20);   /* la foto */
    c.fillStyle = conAlfa(ACENTO, 0.45);
    [0, 1, 2].forEach(function (k) {
      c.fillRect(bx + S * 0.045, py + S * 0.44 + k * S * 0.06, (pw - S * 0.09) * (1 - k * 0.22), S * 0.028);
    });
    c.fillStyle = ACENTO;
    c.fillRect(bx + S * 0.045, py + ph - S * 0.13, pw - S * 0.09, S * 0.07);  /* llamar */
  };

  /* --- Agentes: el bucle, con el agente en medio y sus herramientas ---- */
  GRAFICOS.agentes = function (c, X, Y, S, U) {
    var cx = X + S * 0.40, cy = Y + S * 0.50, R = S * 0.36;
    var box = S * 0.24;

    /* el bucle: un arco casi completo, con punta de flecha */
    trazo(c, U, 0.13);
    var a0 = -Math.PI * 0.35, a1 = Math.PI * 1.45;
    c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
    var ex = cx + Math.cos(a1) * R, ey = cy + Math.sin(a1) * R;
    var t = a1 + Math.PI / 2;                                   /* tangente */
    poli(c, [[ex - Math.cos(t) * S * 0.07 + Math.cos(a1) * S * 0.045, ey - Math.sin(t) * S * 0.07 + Math.sin(a1) * S * 0.045],
             [ex, ey],
             [ex - Math.cos(t) * S * 0.07 - Math.cos(a1) * S * 0.045, ey - Math.sin(t) * S * 0.07 - Math.sin(a1) * S * 0.045]]);
    c.stroke();

    /* cuatro paradas del bucle: plan, acción, resultado, comprobación */
    c.fillStyle = ACENTO;
    [0.05, 0.45, 0.85, 1.25].forEach(function (k) {
      var a = Math.PI * k;
      c.fillRect(cx + Math.cos(a) * R - S * 0.03, cy + Math.sin(a) * R - S * 0.03, S * 0.06, S * 0.06);
    });

    /* el agente, en el centro, con su prompt */
    c.fillStyle = T.fondo;
    c.fillRect(cx - box / 2, cy - box / 2, box, box);
    caja(c, cx - box / 2, cy - box / 2, box, box);
    poli(c, [[cx - box * 0.28, cy - box * 0.18], [cx - box * 0.08, cy], [cx - box * 0.28, cy + box * 0.18]]);
    c.stroke();
    c.fillStyle = ACENTO;
    c.fillRect(cx + box * 0.02, cy + box * 0.08, box * 0.26, box * 0.10);

    /* las herramientas, enchufadas a la derecha */
    var tx = X + S * 0.82, tw = S * 0.16, th = S * 0.13;
    [0, 1, 2].forEach(function (k) {
      var ty = Y + S * 0.22 + k * S * 0.22;
      c.beginPath(); c.moveTo(cx + R, ty + th / 2); c.lineTo(tx, ty + th / 2); c.stroke();
      if (k < 2) caja(c, tx, ty, tw, th, ACENTO);
      else { c.setLineDash([U * 0.34, U * 0.28]); caja(c, tx, ty, tw, th); c.setLineDash([]); }
    });
  };

  /* --- Hermes: el chat en el móvil y las skills que va apilando -------- */
  GRAFICOS.hermes = function (c, X, Y, S, U) {
    /* la burbuja del chat, arriba a la izquierda, con el prompt dentro */
    var bx = X + S * 0.02, by = Y + S * 0.04, bw = S * 0.54, bh = S * 0.32;
    trazo(c, U, 0.14);
    caja(c, bx, by, bw, bh);
    poli(c, [[bx + S * 0.08, by + bh], [bx + S * 0.08, by + bh + S * 0.09], [bx + S * 0.18, by + bh]]);
    c.stroke();
    c.fillStyle = T.fondo;                                      /* abre la burbuja hacia el rabo */
    c.fillRect(bx + S * 0.082, by + bh - S * 0.012, S * 0.096, S * 0.024);
    poli(c, [[bx + S * 0.07, by + S * 0.09], [bx + S * 0.13, by + S * 0.16], [bx + S * 0.07, by + S * 0.23]]);
    c.stroke();
    c.fillStyle = ACENTO;
    c.fillRect(bx + S * 0.17, by + S * 0.125, S * 0.22, S * 0.06);
    c.fillStyle = conAlfa(ACENTO, 0.45);
    c.fillRect(bx + S * 0.07, by + S * 0.255, S * 0.34, S * 0.035);

    /* las skills: una pila abajo a la derecha que crece; la de arriba, aún por aprender */
    var sx = X + S * 0.60, sw = S * 0.36, sh = S * 0.14, hueco = S * 0.04;
    var base = Y + S * 0.96;
    [0, 1, 2].forEach(function (k) {
      var sy = base - (k + 1) * (sh + hueco);
      if (k < 2) caja(c, sx, sy, sw, sh, ACENTO);
      else { c.setLineDash([U * 0.34, U * 0.28]); caja(c, sx, sy, sw, sh); c.setLineDash([]); }
    });

    /* de la conversación a la pila: sale por debajo del rabo, dobla y baja hasta la skill nueva */
    var topePila = base - 3 * (sh + hueco);
    var ly = by + bh + S * 0.20;                                /* por debajo del rabo de la burbuja */
    var mx = sx + sw / 2;
    c.beginPath();
    c.moveTo(bx + S * 0.13, by + bh + S * 0.09);
    c.lineTo(bx + S * 0.13, ly);
    c.lineTo(mx, ly);
    c.lineTo(mx, topePila - S * 0.03);
    c.stroke();
    poli(c, [[mx - S * 0.045, topePila - S * 0.085], [mx, topePila - S * 0.03], [mx + S * 0.045, topePila - S * 0.085]]);
    c.stroke();
  };

  /* --- Conceptos: el mapa entero, desplegado como un índice ----------- */
  GRAFICOS.conceptos = function (c, X, Y, S, U) {
    var mx = X + S * 0.06;                       /* tronco principal */
    var sx = X + S * 0.28;                       /* tronco de los hijos */
    var x1 = X + S * 0.16, x2 = X + S * 0.38;    /* sangrías de cada nivel */
    var h  = S * 0.075;

    /* cada fila: [centro en Y, nivel, ancho de la caja] */
    var filas = [
      [0.14, 1, 0.58],
      [0.27, 2, 0.34],
      [0.40, 2, 0.44],
      [0.53, 1, 0.50],
      [0.66, 2, 0.38],
      [0.79, 1, 0.62],
      [0.92, 2, 0.30]
    ];

    trazo(c, U, 0.11);

    /* el tronco, rematado arriba: de ahí cuelga todo */
    var alto = Y + S * 0.04;
    c.beginPath(); c.moveTo(mx, alto); c.lineTo(mx, Y + S * 0.79); c.stroke();
    c.fillStyle = ACENTO;
    c.fillRect(mx - S * 0.035, alto - S * 0.035, S * 0.07, S * 0.07);

    /* los tramos de los que cuelgan los hijos de cada bloque */
    [[0.14, 0.40], [0.53, 0.66], [0.79, 0.92]].forEach(function (g) {
      c.beginPath();
      c.moveTo(sx, Y + S * g[0] + h / 2);
      c.lineTo(sx, Y + S * g[1]);
      c.stroke();
    });

    filas.forEach(function (f) {
      var y = Y + S * f[0];
      var raiz = f[1] === 1;

      c.beginPath();                              /* el codo hasta la caja */
      c.moveTo(raiz ? mx : sx, y);
      c.lineTo(raiz ? x1 : x2, y);
      c.stroke();

      if (raiz) {
        caja(c, x1, y - h / 2, S * f[2], h, ACENTO);
      } else {
        c.globalAlpha = 0.7;
        caja(c, x2, y - h / 2, S * f[2], h);
        c.globalAlpha = 1;
      }
    });
  };

  /* --- Encargo: la web publicada y el correo que la lleva ------------- */
  GRAFICOS.encargo = function (c, X, Y, S, U) {
    /* el navegador con la web nueva, arriba a la izquierda */
    var nx = X + S * 0.02, ny = Y + S * 0.06, nw = S * 0.68, nh = S * 0.52;
    trazo(c, U, 0.13);
    caja(c, nx, ny, nw, nh);

    var barra = ny + S * 0.09;                       /* la barra del navegador */
    c.beginPath(); c.moveTo(nx, barra); c.lineTo(nx + nw, barra); c.stroke();
    c.fillStyle = ACENTO;
    for (var i = 0; i < 3; i++) {
      c.fillRect(nx + S * 0.035 + i * S * 0.045, ny + S * 0.037, S * 0.022, S * 0.022);
    }
    c.fillStyle = conAlfa(ACENTO, 0.45);             /* la dirección, ya con su enlace */
    c.fillRect(nx + S * 0.19, ny + S * 0.040, nw - S * 0.23, S * 0.016);

    c.fillStyle = ACENTO;                            /* cabecera de la web */
    c.fillRect(nx + S * 0.045, barra + S * 0.045, nw - S * 0.09, S * 0.075);
    c.fillStyle = conAlfa(ACENTO, 0.30);             /* la foto */
    c.fillRect(nx + S * 0.045, barra + S * 0.145, nw * 0.46, S * 0.17);
    c.fillStyle = conAlfa(ACENTO, 0.45);             /* el texto */
    [0, 1, 2].forEach(function (k) {
      c.fillRect(nx + nw * 0.53, barra + S * 0.150 + k * S * 0.048,
                 (nw * 0.40) * (1 - k * 0.18), S * 0.024);
    });
    c.fillStyle = ACENTO;                            /* el botón que ahora sí funciona */
    c.fillRect(nx + nw * 0.53, barra + S * 0.305, nw * 0.24, S * 0.045);

    /* el sobre, abajo a la derecha: la demo sale por correo */
    var sw = S * 0.40, sh = S * 0.27;
    var sx = X + S * 0.56, sy = Y + S * 0.68;
    trazo(c, U, 0.13);
    c.fillStyle = T.fondo;
    c.fillRect(sx, sy, sw, sh);
    caja(c, sx, sy, sw, sh);
    poli(c, [[sx, sy], [sx + sw / 2, sy + sh * 0.58], [sx + sw, sy]]);
    c.stroke();

    /* del navegador al sobre: el enlace que se manda */
    c.beginPath();
    c.moveTo(nx + nw * 0.30, ny + nh);
    c.lineTo(nx + nw * 0.30, sy + sh * 0.45);
    c.lineTo(sx - S * 0.04, sy + sh * 0.45);
    c.stroke();
    poli(c, [[sx - S * 0.095, sy + sh * 0.45 - S * 0.045],
             [sx - S * 0.04, sy + sh * 0.45],
             [sx - S * 0.095, sy + sh * 0.45 + S * 0.045]]);
    c.stroke();
  };

  /* --- Pipeline: los roles en cadena, la salida de uno entrando en el
         siguiente, con el punto donde para a esperar a la persona -------- */
  GRAFICOS.pipeline = function (c, X, Y, S, U) {
    var w = S * 0.27, h = S * 0.15;                 /* cada rol, una caja */
    var paso = S * 0.235;
    var cajas = [0, 1, 2, 3].map(function (k) {
      return { x: X + S * 0.02 + k * paso, y: Y + S * 0.02 + k * paso };
    });

    trazo(c, U, 0.13);

    /* de cada rol al siguiente: baja desde su salida, dobla, y entra por
       la izquierda del que viene */
    cajas.forEach(function (b, k) {
      if (k === cajas.length - 1) return;
      var n = cajas[k + 1];
      var sx = b.x + w * 0.62, ey = n.y + h / 2;
      c.beginPath();
      c.moveTo(sx, b.y + h);
      c.lineTo(sx, ey);
      c.lineTo(n.x - S * 0.02, ey);
      c.stroke();
      poli(c, [[n.x - S * 0.07, ey - S * 0.04], [n.x - S * 0.02, ey], [n.x - S * 0.07, ey + S * 0.04]]);
      c.stroke();
    });

    cajas.forEach(function (b, k) {
      var primera = k === 0, ultima = k === cajas.length - 1;
      if (primera) {
        /* la tarjeta de Notion que lo dispara */
        caja(c, b.x, b.y, w, h, conAlfa(ACENTO, 0.30));
        c.fillStyle = ACENTO;
        c.fillRect(b.x + S * 0.03, b.y + S * 0.03, S * 0.04, S * 0.04);
        c.fillRect(b.x + S * 0.09, b.y + S * 0.035, w * 0.55, S * 0.03);
        c.fillRect(b.x + S * 0.03, b.y + S * 0.095, w * 0.75, S * 0.02);
      } else if (ultima) {
        /* la pieza terminada */
        caja(c, b.x, b.y, w, h, ACENTO);
        c.fillStyle = T.fondo;
        c.fillRect(b.x + S * 0.03, b.y + S * 0.03, w * 0.55, S * 0.03);
        c.fillRect(b.x + S * 0.03, b.y + S * 0.08, w * 0.35, S * 0.02);
        c.fillRect(b.x + w - S * 0.07, b.y + h - S * 0.07, S * 0.04, S * 0.04);
      } else {
        /* un rol: caja vacía con su salida, que es lo que baja al siguiente */
        c.fillStyle = T.fondo;
        c.fillRect(b.x, b.y, w, h);
        caja(c, b.x, b.y, w, h);
        c.fillStyle = conAlfa(ACENTO, 0.45);
        c.fillRect(b.x + S * 0.03, b.y + S * 0.035, w * 0.5, S * 0.025);
        c.fillStyle = ACENTO;
        c.fillRect(b.x + w * 0.52, b.y + h - S * 0.045, w * 0.20, S * 0.045);
      }
    });

    /* el punto de control: la persona, antes de la pieza final */
    var ult = cajas[cajas.length - 1], pen = cajas[cajas.length - 2];
    var px = pen.x + w * 0.62, py = ult.y + h / 2;
    var d = S * 0.09;
    c.fillStyle = T.fondo;
    c.fillRect(px - d / 2, py - d / 2, d, d);
    c.setLineDash([U * 0.34, U * 0.28]);
    caja(c, px - d / 2, py - d / 2, d, d);
    c.setLineDash([]);
  };

  /* --- UGC con Higgsfield: la creadora, las ocho casillas, el clip ------
     El recorrido entero en una imagen: una cara que se genera una sola vez,
     la hoja de ocho viñetas —cada una con su encuadre, que es lo que fuerza
     los cortes— y el vertical con voz que sale de ahí. */
  GRAFICOS.ugc = function (c, X, Y, S, U) {
    /* un busto: la cabeza y los hombros, que es todo lo que hace falta */
    function busto(c, cx, cy, r, color) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.arc(cx, cy + r * 2.75, r * 1.95, Math.PI, 0);
      c.closePath();
      c.fill();
    }

    trazo(c, U, 0.13);

    /* 1 · la creadora: una ficha 3:4 que ya no se vuelve a tocar */
    var px = X + S * 0.02, py = Y + S * 0.055, pw = S * 0.185, ph = S * 0.247;
    c.fillStyle = T.fondo;
    c.fillRect(px, py, pw, ph);
    caja(c, px, py, pw, ph);
    busto(c, px + pw / 2, py + ph * 0.36, S * 0.028, ACENTO);

    /* 2 · las ocho viñetas, cada una con su encuadre distinto: la barra de
       dentro cambia de alto en cada una, que es justo lo que evita el fundido */
    var sw = S * 0.068, gap = S * 0.0145, sh = sw * 16 / 9;
    var sx = X + S * 0.335, sy = Y + S * 0.118;
    var altos = [0.55, 0.22, 0.14, 0.72, 0.40, 0.16, 0.30, 0.62];

    var ejeY = py + ph / 2;
    c.beginPath();
    c.moveTo(px + pw + S * 0.025, ejeY);
    c.lineTo(sx - S * 0.025, ejeY);
    c.stroke();
    poli(c, [[sx - S * 0.075, ejeY - S * 0.038], [sx - S * 0.025, ejeY], [sx - S * 0.075, ejeY + S * 0.038]]);
    c.stroke();

    altos.forEach(function (f, k) {
      var x = sx + k * (sw + gap);
      c.fillStyle = T.fondo;
      c.fillRect(x, sy, sw, sh);
      caja(c, x, sy, sw, sh);
      var bh = sh * f, bw = sw * 0.52;
      c.fillStyle = conAlfa(ACENTO, 0.55 + f * 0.45);
      c.fillRect(x + (sw - bw) / 2, sy + sh - bh - sh * 0.09, bw, bh);
    });

    /* 3 · el clip vertical que sale de la hoja, con la voz ya dentro */
    var cw = S * 0.30, ch = cw * 16 / 9;
    var cx = X + (S - cw) / 2, cy = Y + S * 0.40;

    /* baja desde la última viñeta: el octavo tiempo es el que entrega el clip */
    var codo = Y + S * 0.325, salida = sx + (sw * 8 + gap * 7) - sw / 2;
    c.beginPath();
    c.moveTo(salida, sy + sh);
    c.lineTo(salida, codo);
    c.lineTo(cx + cw / 2, codo);
    c.lineTo(cx + cw / 2, cy - S * 0.025);
    c.stroke();
    poli(c, [[cx + cw / 2 - S * 0.038, cy - S * 0.075], [cx + cw / 2, cy - S * 0.025], [cx + cw / 2 + S * 0.038, cy - S * 0.075]]);
    c.stroke();

    caja(c, cx, cy, cw, ch, ACENTO);
    busto(c, cx + cw / 2, cy + ch * 0.30, S * 0.042, T.fondo);

    /* la onda de voz: el audio es parte del render, no un paso aparte */
    var barras = [0.30, 0.62, 1, 0.48, 0.80, 0.34];
    var bw2 = S * 0.017, sep = S * 0.011, alto = S * 0.062;
    var ox = cx + cw / 2 - (barras.length * bw2 + (barras.length - 1) * sep) / 2;
    var oy = cy + ch * 0.80;
    c.fillStyle = T.fondo;
    barras.forEach(function (f, k) {
      var h = alto * f;
      c.fillRect(ox + k * (bw2 + sep), oy - h / 2, bw2, h);
    });
  };

  /* --- Guiones: el mes en el calendario y el guion con su gancho ------- */
  GRAFICOS.guiones = function (c, X, Y, S, U) {
    /* el calendario: treinta casillas, seis por semana, las de los guiones
       ya escritos llenas y el resto esperando */
    var cols = 6, filas = 5;
    var cw = S * 0.075, hueco = S * 0.022;
    var cx0 = X + S * 0.02, cy0 = Y + S * 0.08;
    var escritos = 17;
    trazo(c, U, 0.09);
    for (var i = 0; i < cols * filas; i++) {
      var col = i % cols, fila = Math.floor(i / cols);
      var x = cx0 + col * (cw + hueco), y = cy0 + fila * (cw + hueco);
      if (i < escritos) caja(c, x, y, cw, cw, ACENTO);
      else { c.globalAlpha = 0.55; caja(c, x, y, cw, cw); c.globalAlpha = 1; }
    }

    /* la hoja del guion, a la derecha, con el gancho en grande arriba */
    var hx = X + S * 0.66, hy = Y + S * 0.02, hw = S * 0.32, hh = S * 0.60;
    trazo(c, U, 0.13);
    c.fillStyle = T.fondo;
    c.fillRect(hx, hy, hw, hh);
    caja(c, hx, hy, hw, hh);
    c.fillStyle = ACENTO;                              /* el gancho */
    c.fillRect(hx + S * 0.04, hy + S * 0.05, hw - S * 0.08, S * 0.06);
    c.fillStyle = conAlfa(ACENTO, 0.45);               /* el desarrollo */
    [0, 1, 2, 3, 4].forEach(function (k) {
      c.fillRect(hx + S * 0.04, hy + S * 0.16 + k * S * 0.055,
                 (hw - S * 0.08) * (k === 4 ? 0.45 : 1 - (k % 2) * 0.22), S * 0.025);
    });
    c.fillStyle = ACENTO;                              /* la llamada a la acción */
    c.fillRect(hx + S * 0.04, hy + hh - S * 0.11, (hw - S * 0.08) * 0.55, S * 0.045);

    /* del guion al calendario: entra en el primer día que queda por escribir */
    var dia = escritos;
    var dx = cx0 + (dia % cols) * (cw + hueco) + cw;
    var dy = cy0 + Math.floor(dia / cols) * (cw + hueco) + cw / 2;
    c.beginPath();
    c.moveTo(hx, dy);
    c.lineTo(dx + S * 0.02, dy);
    c.stroke();
    poli(c, [[dx + S * 0.075, dy - S * 0.04], [dx + S * 0.02, dy], [dx + S * 0.075, dy + S * 0.04]]);
    c.stroke();

    /* la skill, debajo: la voz de la que sale cada guion */
    var sd = S * 0.10, sx = hx + hw / 2 - sd / 2, sy = hy + hh + S * 0.12;
    c.beginPath(); c.moveTo(hx + hw / 2, sy); c.lineTo(hx + hw / 2, hy + hh); c.stroke();
    poli(c, [[hx + hw / 2 - S * 0.04, hy + hh + S * 0.055], [hx + hw / 2, hy + hh], [hx + hw / 2 + S * 0.04, hy + hh + S * 0.055]]);
    c.stroke();
    c.fillStyle = T.fondo;
    c.fillRect(sx, sy, sd, sd);
    c.setLineDash([U * 0.34, U * 0.28]);
    caja(c, sx, sy, sd, sd);
    c.setLineDash([]);
  };

  /* --- Fotos: tu cara entra, sale la imagen que para el feed ---------- */
  GRAFICOS.fotos = function (c, X, Y, S, U) {
    trazo(c, U, 0.13);

    /* la foto que subes: de frente, pequeña, sin tocar */
    var px = X + S * 0.02, py = Y + S * 0.10, pw = S * 0.20, ph = pw * 5 / 4;
    c.fillStyle = T.fondo;
    c.fillRect(px, py, pw, ph);
    caja(c, px, py, pw, ph);
    c.fillStyle = ACENTO;
    c.beginPath(); c.arc(px + pw / 2, py + ph * 0.40, pw * 0.20, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(px + pw / 2, py + ph * 1.0, pw * 0.36, Math.PI, 0); c.closePath(); c.fill();

    /* el prompt la lleva al 4:5 */
    var fx = X + S * 0.42, fy = Y + S * 0.02, fw = S * 0.50, fh = fw * 5 / 4;
    var ejeY = py + ph / 2;
    c.beginPath(); c.moveTo(px + pw + S * 0.03, ejeY); c.lineTo(fx - S * 0.03, ejeY); c.stroke();
    poli(c, [[fx - S * 0.08, ejeY - S * 0.04], [fx - S * 0.03, ejeY], [fx - S * 0.08, ejeY + S * 0.04]]);
    c.stroke();

    /* la imagen: cabeza enorme sobre un cuerpo de juguete diminuto */
    caja(c, fx, fy, fw, fh, ACENTO);
    var cx = fx + fw / 2, r = fw * 0.30;
    c.fillStyle = T.fondo;
    c.beginPath(); c.arc(cx, fy + fh * 0.36, r, 0, Math.PI * 2); c.fill();
    var bw = fw * 0.16, by = fy + fh * 0.36 + r + fh * 0.015;
    c.fillRect(cx - bw / 2, by, bw, fh * 0.12);                      /* torso */
    c.fillRect(cx - bw / 2, by + fh * 0.13, bw * 0.46, fh * 0.13);   /* piernas */
    c.fillRect(cx + bw * 0.04, by + fh * 0.13, bw * 0.46, fh * 0.13);
    c.fillRect(cx - bw / 2 - fw * 0.05, by + fh * 0.01, fw * 0.04, fh * 0.09);  /* brazos */
    c.fillRect(cx + bw / 2 + fw * 0.01, by - fh * 0.03, fw * 0.04, fh * 0.09);

    /* el feed se para: las publicaciones de alrededor, apagadas */
    c.globalAlpha = 0.45;
    trazo(c, U, 0.09);
    caja(c, fx, fy + fh + S * 0.05, fw, S * 0.10);
    caja(c, px, py + ph + S * 0.08, pw, S * 0.22);
    c.globalAlpha = 1;
  };

  /* --- Método: un día de trabajo comprimido en dos minutos, y el cierre - */
  GRAFICOS.metodo = function (c, X, Y, S, U) {
    trazo(c, U, 0.13);

    /* el día de cálculos a mano: una barra larga, en ocho horas */
    var bx = X + S * 0.02, by = Y + S * 0.08, bw = S * 0.96, bh = S * 0.14;
    caja(c, bx, by, bw, bh);
    c.fillStyle = conAlfa(ACENTO, 0.30);
    c.fillRect(bx, by, bw, bh);
    trazo(c, U, 0.07);
    for (var h = 1; h < 8; h++) {
      var hx = bx + bw * h / 8;
      c.beginPath(); c.moveTo(hx, by); c.lineTo(hx, by + bh); c.stroke();
    }

    /* el embudo: el agente lo comprime */
    trazo(c, U, 0.13);
    var fy = by + bh + S * 0.05, fh = S * 0.22, cx = X + S * 0.30;
    c.globalAlpha = 0.55;
    poli(c, [[bx, fy], [cx - S * 0.03, fy + fh]]); c.stroke();
    poli(c, [[bx + bw, fy], [cx + S * 0.03, fy + fh]]); c.stroke();
    c.globalAlpha = 1;

    /* los dos minutos: un bloque diminuto y lleno */
    var mw = S * 0.08, my = fy + fh + S * 0.03;
    caja(c, cx - mw / 2, my, mw, mw, ACENTO);

    /* del bloque al cliente cerrado */
    var ay = my + mw / 2, kx = X + S * 0.62;
    c.beginPath(); c.moveTo(cx + mw / 2 + S * 0.03, ay); c.lineTo(kx - S * 0.03, ay); c.stroke();
    poli(c, [[kx - S * 0.08, ay - S * 0.04], [kx - S * 0.03, ay], [kx - S * 0.08, ay + S * 0.04]]);
    c.stroke();

    /* el cliente: un documento firmado con su marca de aprobado */
    var dw = S * 0.30, dh = S * 0.38, dx = kx, dy = ay - dh * 0.15;
    c.fillStyle = T.fondo;
    c.fillRect(dx, dy, dw, dh);
    caja(c, dx, dy, dw, dh);
    c.fillStyle = conAlfa(ACENTO, 0.45);
    [0, 1, 2].forEach(function (k) {
      c.fillRect(dx + S * 0.035, dy + S * 0.05 + k * S * 0.055, (dw - S * 0.07) * (k === 2 ? 0.6 : 1), S * 0.022);
    });
    trazo(c, U, 0.17);
    poli(c, [[dx + dw * 0.30, dy + dh * 0.70], [dx + dw * 0.45, dy + dh * 0.84], [dx + dw * 0.74, dy + dh * 0.56]]);
    c.stroke();
  };

  /* --- Loops: seis agentes en la rueda, la Memoria en el centro --------
     Cada agente, una caja en el anillo; el trabajo da la vuelta de uno a
     otro. Todos leen del centro, que es lo que se monta primero. El último
     de la vuelta, el Relevo, va punteado: solo entra cuando lo demás gira. */
  GRAFICOS.loops = function (c, X, Y, S, U) {
    var cx = X + S * 0.50, cy = Y + S * 0.50, R = S * 0.38;
    var b = S * 0.15;                                  /* cada agente */
    var pos = [0, 1, 2, 3, 4, 5].map(function (k) {
      var a = -Math.PI / 2 + k * Math.PI / 3;
      return [cx + Math.cos(a) * R, cy + Math.sin(a) * R];
    });

    /* del centro a cada agente: lo que leen de la Memoria */
    c.globalAlpha = 0.45;
    trazo(c, U, 0.09);
    c.setLineDash([U * 0.34, U * 0.28]);
    pos.forEach(function (p) {
      c.beginPath(); c.moveTo(cx, cy); c.lineTo(p[0], p[1]); c.stroke();
    });
    c.setLineDash([]);
    c.globalAlpha = 1;

    /* la vuelta: de cada agente al siguiente, con su flecha */
    trazo(c, U, 0.13);
    pos.forEach(function (p, k) {
      var n = pos[(k + 1) % 6];
      var dx = n[0] - p[0], dy = n[1] - p[1], L = Math.sqrt(dx * dx + dy * dy);
      var ux = dx / L, uy = dy / L, m = b * 0.72;
      var x0 = p[0] + ux * m, y0 = p[1] + uy * m, x1 = n[0] - ux * m, y1 = n[1] - uy * m;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      var f = S * 0.05, g = S * 0.032;
      poli(c, [[x1 - ux * f - uy * g, y1 - uy * f + ux * g], [x1, y1],
               [x1 - ux * f + uy * g, y1 - uy * f - ux * g]]);
      c.stroke();
    });

    /* los agentes: los cinco primeros con su salida; el Relevo, punteado */
    pos.forEach(function (p, k) {
      var x = p[0] - b / 2, y = p[1] - b / 2;
      c.fillStyle = T.fondo;
      c.fillRect(x, y, b, b);
      if (k === 5) {
        c.setLineDash([U * 0.34, U * 0.28]);
        caja(c, x, y, b, b);
        c.setLineDash([]);
        return;
      }
      caja(c, x, y, b, b);
      c.fillStyle = conAlfa(ACENTO, 0.45);
      c.fillRect(x + b * 0.18, y + b * 0.24, b * 0.64, b * 0.12);
      c.fillStyle = ACENTO;
      c.fillRect(x + b * 0.18, y + b * 0.56, b * (0.30 + (k % 3) * 0.12), b * 0.18);
    });

    /* la Memoria: el archivo lleno, en el centro */
    var m = S * 0.22;
    caja(c, cx - m / 2, cy - m / 2, m, m, ACENTO);
    c.fillStyle = T.fondo;
    [0, 1, 2, 3].forEach(function (k) {
      c.fillRect(cx - m * 0.32, cy - m * 0.28 + k * m * 0.17, m * (k === 3 ? 0.36 : 0.64), m * 0.07);
    });
  };

  /* --- Vídeos para marcas: un producto, tres ángulos, uno gana ----------
     Lo que se lleva el lector en una imagen: la foto del cliente entra una
     vez, salen tres verticales con el mismo producto encuadrado distinto y,
     debajo, el test que dice cuál vende. */
  GRAFICOS.rodaje = function (c, X, Y, S, U) {
    /* el producto: un frasco con su tapón y su etiqueta, siempre el mismo */
    function frasco(cx, base, h, color, giro) {
      var w = h * 0.46;
      c.save();
      c.translate(cx, base);
      c.rotate(giro || 0);
      c.fillStyle = color;
      c.fillRect(-w / 2, -h, w, h);                        /* cuerpo */
      c.fillRect(-w * 0.22, -h * 1.2, w * 0.44, h * 0.2);  /* tapón */
      c.fillStyle = color === T.fondo ? ACENTO : T.fondo;  /* etiqueta */
      c.fillRect(-w * 0.32, -h * 0.62, w * 0.64, h * 0.26);
      c.restore();
    }

    trazo(c, U, 0.13);

    /* 1 · la foto del cliente: el producto tal cual, sin tocar */
    var px = X + S * 0.02, py = Y + S * 0.18, pw = S * 0.20, ph = S * 0.20;
    c.fillStyle = T.fondo;
    c.fillRect(px, py, pw, ph);
    caja(c, px, py, pw, ph);
    frasco(px + pw / 2, py + ph * 0.86, ph * 0.56, ACENTO);

    /* 2 · tres verticales 9:16, el mismo frasco con tres encuadres */
    var fw = S * 0.18, fh = fw * 16 / 9, gap = S * 0.035;
    var fx0 = X + S * 0.33, fy = Y + S * 0.12;

    /* la foto entra en la fila de verticales */
    var ejeY = py + ph / 2;
    c.beginPath(); c.moveTo(px + pw + S * 0.025, ejeY); c.lineTo(fx0 - S * 0.025, ejeY); c.stroke();
    poli(c, [[fx0 - S * 0.07, ejeY - S * 0.035], [fx0 - S * 0.025, ejeY], [fx0 - S * 0.07, ejeY + S * 0.035]]);
    c.stroke();

    var planos = [
      { h: 0.30, base: 0.78, giro: 0 },      /* A · plano general */
      { h: 0.52, base: 0.92, giro: -0.22 },  /* B · en la mano, inclinado */
      { h: 0.80, base: 1.10, giro: 0 }       /* C · plano detalle */
    ];
    var gana = 1;
    planos.forEach(function (p, k) {
      var x = fx0 + k * (fw + gap);
      c.save();
      c.beginPath(); c.rect(x, fy, fw, fh); c.clip();
      if (k === gana) { c.fillStyle = ACENTO; c.fillRect(x, fy, fw, fh); }
      else { c.fillStyle = T.fondo; c.fillRect(x, fy, fw, fh); }
      frasco(x + fw / 2, fy + fh * p.base, fh * p.h * 0.62, k === gana ? T.fondo : ACENTO, p.giro);
      c.restore();
      trazo(c, U, 0.13);
      caja(c, x, fy, fw, fh);
    });

    /* 3 · el test: mismo presupuesto, tres barras, una se dispara */
    var base = fy + fh + S * 0.25, alturas = [0.07, 0.17, 0.05];
    trazo(c, U, 0.09);
    c.beginPath(); c.moveTo(fx0 - S * 0.02, base); c.lineTo(fx0 + 3 * fw + 2 * gap + S * 0.02, base); c.stroke();
    alturas.forEach(function (a, k) {
      var x = fx0 + k * (fw + gap) + fw * 0.25, w = fw * 0.5, h = S * a;
      if (k === gana) caja(c, x, base - h, w, h, ACENTO);
      else { c.globalAlpha = 0.55; trazo(c, U, 0.09); caja(c, x, base - h, w, h); c.globalAlpha = 1; }
    });
  };

  /* --- Radar: lo que se queda conectado a Claude y lo que se cae ------- */
  GRAFICOS.radar = function (c, X, Y, S, U) {
    var cx = X + S * 0.50, cy = Y + S * 0.50;

    /* los anillos del radar, apagados */
    trazo(c, U, 0.07);
    c.globalAlpha = 0.35;
    [0.22, 0.36, 0.48].forEach(function (r) {
      c.beginPath(); c.arc(cx, cy, S * r, 0, Math.PI * 2); c.stroke();
    });
    c.globalAlpha = 1;

    /* el centro: Claude, lleno */
    var cd = S * 0.16;
    caja(c, cx - cd / 2, cy - cd / 2, cd, cd, ACENTO);

    /* las que tienen futuro: llenas y enchufadas al centro */
    trazo(c, U, 0.11);
    var vivas = [[-0.30, -0.28], [0.30, -0.30], [0.34, 0.08], [-0.34, 0.06]];
    var vd = S * 0.09;
    vivas.forEach(function (p) {
      var x = cx + S * p[0], y = cy + S * p[1];
      c.strokeStyle = ACENTO;
      c.beginPath(); c.moveTo(x, y); c.lineTo(cx, cy); c.stroke();
      c.fillStyle = T.fondo;
      c.fillRect(x - vd / 2, y - vd / 2, vd, vd);
      caja(c, x - vd / 2, y - vd / 2, vd, vd, conAlfa(ACENTO, 0.85));
    });
    /* el centro vuelve a pintarse encima de los cables */
    caja(c, cx - cd / 2, cy - cd / 2, cd, cd, ACENTO);

    /* las que se caen: huecas, desconectadas, hacia abajo y tachadas */
    var caidas = [[-0.22, 0.34], [0.04, 0.42], [0.26, 0.36]];
    caidas.forEach(function (p, k) {
      var x = cx + S * p[0], y = cy + S * p[1];
      c.globalAlpha = 0.5 - k * 0.1;
      trazo(c, U, 0.09);
      c.setLineDash([U * 0.3, U * 0.25]);
      caja(c, x - vd / 2, y - vd / 2, vd, vd);
      c.setLineDash([]);
      c.beginPath();                                   /* la cruz */
      c.moveTo(x - vd * 0.32, y - vd * 0.32); c.lineTo(x + vd * 0.32, y + vd * 0.32);
      c.moveTo(x + vd * 0.32, y - vd * 0.32); c.lineTo(x - vd * 0.32, y + vd * 0.32);
      c.stroke();
      c.globalAlpha = 1;
    });

    /* y la flecha que baja: van saliendo del radar */
    trazo(c, U, 0.09);
    c.globalAlpha = 0.5;
    var fx = X + S * 0.93, fy0 = cy + S * 0.18, fy1 = cy + S * 0.44;
    c.beginPath(); c.moveTo(fx, fy0); c.lineTo(fx, fy1); c.stroke();
    poli(c, [[fx - S * 0.03, fy1 - S * 0.04], [fx, fy1], [fx + S * 0.03, fy1 - S * 0.04]]);
    c.stroke();
    c.globalAlpha = 1;
  };

  /* --- DeepSeek: el agente, y el cerebro que le enchufas (con su llave) - */
  GRAFICOS.cerebro = function (c, X, Y, S, U) {
    /* el agente, a la izquierda: un marco con su prompt */
    var ax = X + S * 0.02, ay = Y + S * 0.30, aw = S * 0.30, ah = S * 0.34;
    trazo(c, U, 0.14);
    caja(c, ax, ay, aw, ah);
    poli(c, [[ax + aw * 0.20, ay + ah * 0.30], [ax + aw * 0.40, ay + ah * 0.46],
             [ax + aw * 0.20, ay + ah * 0.62]]);
    c.stroke();
    c.fillStyle = ACENTO;
    c.fillRect(ax + aw * 0.50, ay + ah * 0.52, aw * 0.30, ah * 0.11);

    /* el chip: el modelo, con patillas por los cuatro lados */
    var cs = S * 0.40, kx = X + S * 0.56, ky = Y + S * 0.27;
    var pin = S * 0.035, pl = S * 0.06;
    c.fillStyle = ACENTO;
    for (var i = 0; i < 4; i++) {
      var o = cs * (0.18 + i * 0.213) - pin / 2;
      c.fillRect(kx + o, ky - pl, pin, pl);            /* arriba */
      c.fillRect(kx + o, ky + cs, pin, pl);            /* abajo */
      c.fillRect(kx + cs, ky + o, pl, pin);            /* derecha */
      if (i !== 1 && i !== 2) c.fillRect(kx - pl, ky + o, pl, pin);  /* izquierda, deja hueco al cable */
    }
    caja(c, kx, ky, cs, cs);

    /* dentro, los pesos: una rejilla que es tuya */
    var n = 4, paso = cs * 0.62 / (n - 1), d = cs * 0.075;
    for (var f = 0; f < n; f++) {
      for (var k = 0; k < n; k++) {
        c.globalAlpha = (f + k) % 3 === 0 ? 1 : 0.45;
        c.fillRect(kx + cs * 0.19 + k * paso - d / 2, ky + cs * 0.19 + f * paso - d / 2, d, d);
      }
    }
    c.globalAlpha = 1;

    /* el cable del agente al chip */
    var my = ay + ah / 2;
    trazo(c, U, 0.14);
    c.beginPath(); c.moveTo(ax + aw, my); c.lineTo(kx, my); c.stroke();
    c.fillStyle = ACENTO;
    c.fillRect(kx - S * 0.075, my - S * 0.035, S * 0.05, S * 0.07);   /* el enchufe */

    /* y la llave colgando del cable: la API key que lo abre */
    var lx = X + S * 0.42, ly = Y + S * 0.82, lr = S * 0.055;
    trazo(c, U, 0.11);
    c.setLineDash([U * 0.3, U * 0.25]);
    c.beginPath(); c.moveTo(lx, my); c.lineTo(lx, ly - lr); c.stroke();
    c.setLineDash([]);
    c.beginPath(); c.arc(lx, ly, lr, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(lx + lr, ly); c.lineTo(lx + S * 0.28, ly); c.stroke();
    c.beginPath();
    c.moveTo(lx + S * 0.20, ly); c.lineTo(lx + S * 0.20, ly + S * 0.05);
    c.moveTo(lx + S * 0.26, ly); c.lineTo(lx + S * 0.26, ly + S * 0.04);
    c.stroke();
  };

  /* --- Un reel → cinco piezas: el vídeo que funcionó, repartido ---------
     A la izquierda el reel vertical, relleno: es la idea ya validada. De él
     salen cinco ramas, una por formato, cada una con su forma reconocible:
     el carrusel apilado, el post en líneas, el sobre, las stories en
     segmentos y un reel nuevo, vacío, por grabar. */
  GRAFICOS.reparto = function (c, X, Y, S, U) {
    /* el reel original */
    var rw = S * 0.24, rh = rw * 16 / 9;
    var rx = X + S * 0.02, ry = Y + (S - rh) / 2;
    caja(c, rx, ry, rw, rh, ACENTO);
    c.fillStyle = T.fondo;
    poli(c, [[rx + rw * 0.40, ry + rh * 0.42], [rx + rw * 0.64, ry + rh * 0.50],
             [rx + rw * 0.40, ry + rh * 0.58]], true);
    c.fill();

    /* las cinco ramas, desde el canto derecho del reel */
    var ox = rx + rw, oy = ry + rh / 2;
    var bx = X + S * 0.47, px = X + S * 0.56, alto = S * 0.15;
    var filas = [0, 1, 2, 3, 4].map(function (k) { return Y + S * 0.10 + k * S * 0.20; });
    trazo(c, U, 0.12);
    c.beginPath(); c.moveTo(ox, oy); c.lineTo(bx - S * 0.06, oy); c.stroke();
    filas.forEach(function (fy) {
      c.beginPath();
      c.moveTo(bx - S * 0.06, oy);
      c.lineTo(bx, fy);
      c.lineTo(px - S * 0.025, fy);
      c.stroke();
    });

    var top = function (k) { return filas[k] - alto / 2; };
    trazo(c, U, 0.12);

    /* 1 · carrusel: tres cuadrados apilados */
    var q = alto * 0.86;
    for (var i = 2; i >= 0; i--) {
      var qx = px + i * S * 0.035, qy = top(0) + (2 - i) * alto * 0.07;
      c.fillStyle = T.fondo; c.fillRect(qx, qy, q, q);
      caja(c, qx, qy, q, q);
    }
    c.fillStyle = conAlfa(ACENTO, 0.45);
    c.fillRect(px + q * 0.18, top(0) + alto * 0.14 + q * 0.30, q * 0.64, q * 0.12);

    /* 2 · post de texto: la primera línea gruesa, el resto finas */
    c.fillStyle = ACENTO;
    c.fillRect(px, top(1) + alto * 0.08, S * 0.36, alto * 0.16);
    c.fillStyle = conAlfa(ACENTO, 0.45);
    [0.40, 0.62, 0.84].forEach(function (f, k) {
      c.fillRect(px, top(1) + alto * f, S * (k === 2 ? 0.20 : 0.30), alto * 0.08);
    });

    /* 3 · email: el sobre */
    var ew = S * 0.24, eh = alto * 0.92, ey = top(2) + alto * 0.04;
    caja(c, px, ey, ew, eh);
    poli(c, [[px, ey], [px + ew / 2, ey + eh * 0.56], [px + ew, ey]]);
    c.stroke();

    /* 4 · stories: cinco segmentos de progreso y la primera, llena */
    var sw = S * 0.064, sg = S * 0.012;
    for (var k = 0; k < 5; k++) {
      c.fillStyle = k === 0 ? ACENTO : conAlfa(ACENTO, 0.35);
      c.fillRect(px + k * (sw + sg), top(3) + alto * 0.05, sw, alto * 0.08);
    }
    caja(c, px, top(3) + alto * 0.24, S * 0.36, alto * 0.70);
    c.beginPath();
    c.arc(px + S * 0.18, top(3) + alto * 0.59, alto * 0.18, 0, Math.PI * 2);
    c.stroke();

    /* 5 · el reel nuevo: vertical, vacío, con su gancho arriba */
    var nw = alto * 0.56, nh = alto;
    caja(c, px, top(4), nw, nh);
    c.fillStyle = ACENTO;
    c.fillRect(px + nw * 0.16, top(4) + nh * 0.14, nw * 0.68, nh * 0.10);
    trazo(c, U, 0.12);
    c.setLineDash([U * 0.3, U * 0.25]);
    c.beginPath();
    c.moveTo(px + nw + S * 0.04, top(4) + nh / 2);
    c.lineTo(px + S * 0.36, top(4) + nh / 2);
    c.stroke();
    c.setLineDash([]);
  };

  /* --- Edición de vídeo con Claude: de la toma al vertical, sin Premiere --
     Arriba, la toma horizontal con la cara a un lado; a su derecha, el
     vertical que sale de ella con la cara ya centrada y sus subtítulos.
     Abajo, la línea de tiempo que monta Claude: tomas cortadas, los huecos
     de silencio fuera, y la música por debajo de la voz. */
  GRAFICOS.montaje = function (c, X, Y, S, U) {
    function cara(cx, cy, r, color) {
      c.fillStyle = color;
      c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(cx, cy + r * 2.6, r * 1.8, Math.PI, 0); c.closePath(); c.fill();
    }

    /* la toma horizontal, con el recorte vertical marcado en discontinua */
    var hx = X + S * 0.02, hy = Y + S * 0.10, hw = S * 0.52, hh = hw * 9 / 16;
    trazo(c, U, 0.13);
    caja(c, hx, hy, hw, hh);
    c.save(); c.beginPath(); c.rect(hx, hy, hw, hh); c.clip();
    cara(hx + hw * 0.66, hy + hh * 0.40, S * 0.032, conAlfa(ACENTO, 0.55));
    c.restore();
    var vw = hh * 9 / 16, vx = hx + hw * 0.66 - vw / 2;
    trazo(c, U, 0.10);
    c.setLineDash([U * 0.3, U * 0.22]);
    caja(c, vx, hy, vw, hh);
    c.setLineDash([]);

    /* la flecha hacia el vertical */
    var fy = hy + hh / 2, f0 = hx + hw + S * 0.03, f1 = X + S * 0.66;
    trazo(c, U, 0.13);
    c.beginPath(); c.moveTo(f0, fy); c.lineTo(f1, fy); c.stroke();
    poli(c, [[f1 - S * 0.04, fy - S * 0.035], [f1, fy], [f1 - S * 0.04, fy + S * 0.035]]);
    c.stroke();

    /* el vertical, relleno, con la cara centrada y el subtítulo */
    var pw = S * 0.26, ph = pw * 16 / 9, px = X + S * 0.70, py = Y + S * 0.02;
    caja(c, px, py, pw, ph, ACENTO);
    c.save(); c.beginPath(); c.rect(px, py, pw, ph); c.clip();
    cara(px + pw / 2, py + ph * 0.36, S * 0.048, T.fondo);
    c.restore();
    c.fillStyle = T.fondo;
    c.fillRect(px + pw * 0.14, py + ph * 0.74, pw * 0.42, ph * 0.045);
    c.fillRect(px + pw * 0.60, py + ph * 0.74, pw * 0.26, ph * 0.045);

    /* la línea de tiempo: pista de vídeo con cortes, pista de música */
    var tx = X + S * 0.02, tw = S * 0.62, ty = Y + S * 0.56, th = S * 0.10;
    var clips = [[0, 0.22], [0.27, 0.48], [0.53, 0.78], [0.83, 1]];
    trazo(c, U, 0.12);
    clips.forEach(function (k, i) {
      var x = tx + tw * k[0], w = tw * (k[1] - k[0]);
      if (i % 2) { c.fillStyle = conAlfa(ACENTO, 0.45); c.fillRect(x, ty, w, th); }
      caja(c, x, ty, w, th);
    });
    /* la música, baja: barras cortas bajo la voz */
    var ay = ty + th + S * 0.10, n = 22, bw = tw / n;
    c.fillStyle = conAlfa(ACENTO, 0.55);
    for (var i = 0; i < n; i++) {
      var h = S * (0.018 + 0.03 * Math.abs(Math.sin(i * 1.7)));
      c.fillRect(tx + i * bw + bw * 0.2, ay - h / 2, bw * 0.6, h);
    }
    /* el cabezal de reproducción */
    var cx = tx + tw * 0.62;
    trazo(c, U, 0.13);
    c.beginPath(); c.moveTo(cx, ty - S * 0.05); c.lineTo(cx, ay + S * 0.06); c.stroke();
    c.fillStyle = ACENTO;
    poli(c, [[cx - S * 0.025, ty - S * 0.08], [cx + S * 0.025, ty - S * 0.08], [cx, ty - S * 0.045]], true);
    c.fill();

    /* y el prompt que lo hace todo: el cursor de la terminal */
    var my = Y + S * 0.92;
    trazo(c, U, 0.13);
    poli(c, [[X + S * 0.02, my - S * 0.04], [X + S * 0.06, my], [X + S * 0.02, my + S * 0.04]]);
    c.stroke();
    c.fillStyle = conAlfa(ACENTO, 0.45);
    c.fillRect(X + S * 0.10, my - S * 0.012, S * 0.40, S * 0.024);
    c.fillStyle = ACENTO;
    c.fillRect(X + S * 0.53, my - S * 0.035, S * 0.025, S * 0.07);
  };

  /* --- Predictor de viralidad: la nota y el segundo en que se van ---------
     Arriba, el marcador sobre 100 con la aguja en zona alta. Abajo, la curva
     de retención del reel con el punto exacto donde cae, marcado. */
  GRAFICOS.termometro = function (c, X, Y, S, U) {
    var gx = X + S * 0.5, gy = Y + S * 0.42, r = S * 0.30;
    /* el arco en diez tramos, cada vez más intenso */
    for (var i = 0; i < 10; i++) {
      var a0 = Math.PI + i * Math.PI / 10 + 0.025, a1 = Math.PI + (i + 1) * Math.PI / 10 - 0.025;
      c.strokeStyle = conAlfa(ACENTO, 0.25 + i * 0.075);
      c.lineWidth = S * 0.06; c.lineCap = 'butt'; c.setLineDash([]);
      c.beginPath(); c.arc(gx, gy, r, a0, a1); c.stroke();
    }
    /* la aguja, en el 85 */
    var ang = Math.PI + Math.PI * 0.85;
    trazo(c, U, 0.18);
    c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + Math.cos(ang) * r * 0.82, gy + Math.sin(ang) * r * 0.82); c.stroke();
    c.fillStyle = ACENTO; c.beginPath(); c.arc(gx, gy, S * 0.03, 0, Math.PI * 2); c.fill();

    /* la curva de retención */
    var bx = X + S * 0.08, bw = S * 0.84, by = Y + S * 0.58, bh = S * 0.34;
    trazo(c, U, 0.10);
    c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by + bh); c.lineTo(bx + bw, by + bh); c.stroke();
    var pts = [[0, 0.05], [0.12, 0.14], [0.30, 0.22], [0.42, 0.26], [0.50, 0.55], [0.62, 0.62], [0.80, 0.68], [1, 0.74]];
    trazo(c, U, 0.15);
    poli(c, pts.map(function (p) { return [bx + bw * p[0], by + bh * p[1]]; })); c.stroke();
    /* el segundo exacto: la caída, marcada */
    var dx = bx + bw * 0.46;
    trazo(c, U, 0.10); c.setLineDash([U * 0.3, U * 0.22]);
    c.beginPath(); c.moveTo(dx, by - S * 0.02); c.lineTo(dx, by + bh); c.stroke(); c.setLineDash([]);
    c.fillStyle = ACENTO; c.beginPath(); c.arc(dx, by + bh * 0.40, S * 0.028, 0, Math.PI * 2); c.fill();
  };

  /* --- Email que convierte: se abre, se lee y se pulsa -------------------
     El sobre abierto con la carta saliendo: un asunto en grueso, pocas
     líneas, un solo botón. Y el cursor justo encima, haciendo clic. */
  GRAFICOS.sobre = function (c, X, Y, S, U) {
    var ex = X + S * 0.12, ew = S * 0.76, ey = Y + S * 0.56, eh = S * 0.38;
    /* la solapa abierta, por detrás de todo */
    trazo(c, U, 0.13);
    poli(c, [[ex, ey], [ex + ew / 2, ey - eh * 0.50], [ex + ew, ey]]); c.stroke();
    /* la carta, saliendo del sobre */
    var lx = ex + ew * 0.10, lw = ew * 0.80, ly = Y + S * 0.04, lh = S * 0.66;
    c.fillStyle = T.fondo; c.fillRect(lx, ly, lw, lh);
    caja(c, lx, ly, lw, lh);
    c.fillStyle = ACENTO; c.fillRect(lx + lw * 0.10, ly + lh * 0.09, lw * 0.62, lh * 0.065);
    c.fillStyle = conAlfa(ACENTO, 0.45);
    [0.23, 0.30, 0.37].forEach(function (f, k) { c.fillRect(lx + lw * 0.10, ly + lh * f, lw * (k === 2 ? 0.45 : 0.78), lh * 0.03); });
    /* el único CTA */
    var cbx = lx + lw * 0.10, cby = ly + lh * 0.48, cbw = lw * 0.46, cbh = lh * 0.10;
    c.fillStyle = ACENTO; c.fillRect(cbx, cby, cbw, cbh);
    /* el frente del sobre, que tapa el pie de la carta */
    c.fillStyle = T.fondo; c.fillRect(ex, ey, ew, eh);
    trazo(c, U, 0.13);
    caja(c, ex, ey, ew, eh);
    poli(c, [[ex, ey], [ex + ew / 2, ey + eh * 0.55], [ex + ew, ey]]); c.stroke();
    /* el cursor, haciendo clic sobre el botón */
    var px = cbx + cbw * 0.78, py = cby + cbh * 0.55, k = S * 0.0021;
    var flecha = [[0, 0], [0, 46], [12, 35], [20, 54], [28, 50], [20, 32], [36, 32]];
    c.fillStyle = T.fondo; c.strokeStyle = ACENTO; c.lineWidth = Math.max(2, U * 0.10);
    poli(c, flecha.map(function (p) { return [px + p[0] * k, py + p[1] * k]; }), true); c.fill(); c.stroke();
    trazo(c, U, 0.10);
    [[-1, -0.6], [-0.2, -1.15], [0.65, -0.75]].forEach(function (d) {
      c.beginPath(); c.moveTo(px + d[0] * S * 0.035, py + d[1] * S * 0.035);
      c.lineTo(px + d[0] * S * 0.07, py + d[1] * S * 0.07); c.stroke();
    });
  };

  /* --- Humanizador: del bloque de IA al texto de una persona -------------
     A la izquierda, líneas todas iguales, sembradas de rayas largas: así se
     reconoce el texto de IA. A la derecha, el mismo texto con frases cortas
     y largas mezcladas, y sin rayas. */
  GRAFICOS.humanizar = function (c, X, Y, S, U) {
    var bw = S * 0.36, lh = S * 0.04, gap = S * 0.075, y0 = Y + S * 0.18;
    var ax = X + S * 0.02, bx = X + S * 0.62;
    /* el bloque de IA: siete líneas idénticas, con su raya en medio */
    for (var i = 0; i < 7; i++) {
      var y = y0 + i * gap;
      c.fillStyle = conAlfa(ACENTO, 0.35);
      c.fillRect(ax, y, bw * 0.42, lh); c.fillRect(ax + bw * 0.58, y, bw * 0.42, lh);
      c.fillStyle = ACENTO; c.fillRect(ax + bw * 0.45, y + lh * 0.25, bw * 0.10, lh * 0.5);  /* la raya — */
    }
    trazo(c, U, 0.11);
    caja(c, ax - S * 0.02, y0 - S * 0.04, bw + S * 0.04, gap * 7 + S * 0.02);
    /* la flecha */
    var fy = y0 + gap * 3 + lh / 2;
    trazo(c, U, 0.14);
    c.beginPath(); c.moveTo(X + S * 0.43, fy); c.lineTo(X + S * 0.56, fy); c.stroke();
    poli(c, [[X + S * 0.52, fy - S * 0.035], [X + S * 0.56, fy], [X + S * 0.52, fy + S * 0.035]]); c.stroke();
    /* el texto humano: longitudes que cambian, una frase muy corta, una opinión en grueso */
    var largos = [0.92, 0.30, 1, 0.74, 0.18, 0.86, 0.55];
    largos.forEach(function (f, k) {
      c.fillStyle = k === 3 ? ACENTO : conAlfa(ACENTO, 0.6);
      c.fillRect(bx, y0 + k * gap - (k === 3 ? lh * 0.25 : 0), bw * f, k === 3 ? lh * 1.5 : lh);
    });
    /* la firma: una línea a mano por debajo */
    trazo(c, U, 0.13);
    c.beginPath();
    var sy = y0 + gap * 7 + S * 0.06;
    c.moveTo(bx, sy);
    c.bezierCurveTo(bx + bw * 0.15, sy - S * 0.06, bx + bw * 0.25, sy + S * 0.05, bx + bw * 0.40, sy - S * 0.01);
    c.bezierCurveTo(bx + bw * 0.55, sy - S * 0.06, bx + bw * 0.65, sy + S * 0.04, bx + bw * 0.85, sy - S * 0.02);
    c.stroke();
  };

  /* --- Ideas en 10 minutos: la entrevista y las veinte ideas -------------
     El micrófono, porque todo sale de lo que cuentas. A la derecha, las
     veinte ideas en rejilla, con las tres mejores marcadas. */
  GRAFICOS.entrevista = function (c, X, Y, S, U) {
    var mx = X + S * 0.16, my = Y + S * 0.22, mw = S * 0.16, mh = S * 0.28;
    trazo(c, U, 0.14);
    c.beginPath();
    c.moveTo(mx - mw / 2, my + mw / 2);
    c.arc(mx, my + mw / 2, mw / 2, Math.PI, 0);
    c.lineTo(mx + mw / 2, my + mh - mw / 2);
    c.arc(mx, my + mh - mw / 2, mw / 2, 0, Math.PI);
    c.closePath(); c.stroke();
    c.fillStyle = conAlfa(ACENTO, 0.45);
    for (var r = 0; r < 3; r++) c.fillRect(mx - mw * 0.28, my + mh * (0.30 + r * 0.14), mw * 0.56, mh * 0.05);
    c.beginPath(); c.arc(mx, my + mh * 0.62, mw * 0.85, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    c.beginPath(); c.moveTo(mx, my + mh * 0.62 + mw * 0.85); c.lineTo(mx, Y + S * 0.82); c.stroke();
    c.beginPath(); c.moveTo(mx - S * 0.08, Y + S * 0.82); c.lineTo(mx + S * 0.08, Y + S * 0.82); c.stroke();
    /* las ondas de voz hacia la rejilla */
    trazo(c, U, 0.11);
    [0.06, 0.11].forEach(function (d) {
      c.beginPath(); c.arc(mx + mw * 0.6, my + mh * 0.35, S * d + mw * 0.3, -0.35 * Math.PI, 0.35 * Math.PI); c.stroke();
    });
    /* veinte ideas, cuatro columnas por cinco filas; las tres mejores, llenas */
    var gx = X + S * 0.44, gy = Y + S * 0.08, cw = S * 0.12, ch = S * 0.13, sx = S * 0.025, sy = S * 0.035;
    var top = [1, 6, 14];
    trazo(c, U, 0.10);
    for (var k = 0; k < 20; k++) {
      var x = gx + (k % 4) * (cw + sx), y = gy + Math.floor(k / 4) * (ch + sy);
      if (top.indexOf(k) > -1) { caja(c, x, y, cw, ch, ACENTO); }
      else {
        caja(c, x, y, cw, ch);
        c.fillStyle = conAlfa(ACENTO, 0.35);
        c.fillRect(x + cw * 0.18, y + ch * 0.30, cw * 0.64, ch * 0.10);
        c.fillRect(x + cw * 0.18, y + ch * 0.55, cw * 0.40, ch * 0.10);
      }
    }
  };

  /* --- Validador 2.0: el panel de cinco clientes simulados ---------------
     Cinco bustos distintos, cada uno con su respuesta encima: sí, no o
     quizá. Debajo, el recuento que da el veredicto. */
  GRAFICOS.panel = function (c, X, Y, S, U) {
    var n = 5, paso = S * 0.19, x0 = X + S * 0.12, cy = Y + S * 0.46, r = S * 0.045;
    var resp = ['si', 'no', 'quiza', 'si', 'no'];
    var escala = [1, 0.9, 1.08, 0.95, 1.02];
    resp.forEach(function (v, k) {
      var cx = x0 + k * paso, rr = r * escala[k];
      var lleno = v === 'si';
      c.fillStyle = lleno ? ACENTO : conAlfa(ACENTO, 0.35);
      c.beginPath(); c.arc(cx, cy, rr, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(cx, cy + rr * 2.75, rr * 1.9, Math.PI, 0); c.closePath(); c.fill();
      /* la respuesta, en un bocadillo encima */
      var by = Y + S * 0.15, bs = S * 0.13;
      trazo(c, U, 0.11);
      caja(c, cx - bs / 2, by, bs, bs * 0.82);
      poli(c, [[cx - bs * 0.12, by + bs * 0.82], [cx, by + bs * 1.0], [cx + bs * 0.12, by + bs * 0.82]]); c.stroke();
      var mx = cx, my = by + bs * 0.41, m = bs * 0.22;
      trazo(c, U, 0.15);
      if (v === 'si') { poli(c, [[mx - m, my], [mx - m * 0.25, my + m * 0.7], [mx + m, my - m * 0.7]]); c.stroke(); }
      else if (v === 'no') {
        c.beginPath(); c.moveTo(mx - m * 0.75, my - m * 0.75); c.lineTo(mx + m * 0.75, my + m * 0.75);
        c.moveTo(mx + m * 0.75, my - m * 0.75); c.lineTo(mx - m * 0.75, my + m * 0.75); c.stroke();
      } else {
        c.beginPath(); c.arc(mx, my - m * 0.35, m * 0.45, Math.PI * 1.1, Math.PI * 0.45); c.lineTo(mx, my + m * 0.4); c.stroke();
        c.fillStyle = ACENTO; c.beginPath(); c.arc(mx, my + m * 0.85, U * 0.12, 0, Math.PI * 2); c.fill();
      }
    });
    /* el recuento: cinco casillas, dos llenas */
    var tw = S * 0.11, tg = S * 0.025, tx = X + (S - (tw * 5 + tg * 4)) / 2, ty = Y + S * 0.80;
    trazo(c, U, 0.11);
    for (var i = 0; i < 5; i++) {
      if (i < 2) caja(c, tx + i * (tw + tg), ty, tw, S * 0.05, ACENTO);
      else caja(c, tx + i * (tw + tg), ty, tw, S * 0.05);
    }
  };

  /* --- Tutor personalizado: aprender y no olvidarlo ----------------------
     La curva del olvido rota por los repasos: mañana, a los tres días y a
     la semana. Cada repaso la sube, y cada vez cae más despacio. */
  GRAFICOS.tutor = function (c, X, Y, S, U) {
    var ax = X + S * 0.08, aw = S * 0.86, ay = Y + S * 0.14, ah = S * 0.60;
    trazo(c, U, 0.11);
    c.beginPath(); c.moveTo(ax, ay - S * 0.03); c.lineTo(ax, ay + ah); c.lineTo(ax + aw, ay + ah); c.stroke();
    /* los repasos, en los días 1, 3 y 7 de una escala de 10 */
    var dias = [0, 1, 3, 7], fin = 10, caidas = [0.55, 0.32, 0.17, 0.08];
    var dx = function (d) { return ax + aw * (0.02 + 0.96 * d / fin); };
    var dy = function (v) { return ay + ah * (1 - v); };
    trazo(c, U, 0.15);
    c.beginPath();
    dias.forEach(function (d0, k) {
      var d1 = k < dias.length - 1 ? dias[k + 1] : fin;
      for (var t = 0; t <= 24; t++) {
        var d = d0 + (d1 - d0) * t / 24;
        var v = 0.95 - caidas[k] * (1 - Math.exp(-(d - d0) * 1.6 / Math.max(1, d1 - d0)));
        if (k === 0 && t === 0) c.moveTo(dx(d), dy(v)); else c.lineTo(dx(d), dy(v));
      }
    });
    c.stroke();
    /* los puntos de repaso y su marca en el eje */
    dias.slice(1).forEach(function (d) {
      c.fillStyle = ACENTO; c.beginPath(); c.arc(dx(d), dy(0.95), S * 0.025, 0, Math.PI * 2); c.fill();
      trazo(c, U, 0.10); c.setLineDash([U * 0.3, U * 0.22]);
      c.beginPath(); c.moveTo(dx(d), dy(0.95) + S * 0.03); c.lineTo(dx(d), ay + ah); c.stroke(); c.setLineDash([]);
    });
    /* debajo, el mapa del tema: bloques de lo básico a lo avanzado */
    var bx = ax, by = Y + S * 0.84, bw = S * 0.12, bg = S * 0.026;
    for (var i = 0; i < 6; i++) {
      var h = S * (0.03 + i * 0.012);
      if (i < 2) caja(c, bx + i * (bw + bg), by + S * 0.10 - h, bw, h, ACENTO);
      else { trazo(c, U, 0.10); caja(c, bx + i * (bw + bg), by + S * 0.10 - h, bw, h); }
    }
  };

  /* --- Instagram: tu cuenta, cinco agentes y una llave oficial ----------
     A la izquierda, el móvil con tu rejilla de publicaciones. A la derecha,
     los cinco agentes. Entre los dos, un solo cable con un candado cerrado:
     entran por la puerta de Meta, no por tu contraseña. */
  GRAFICOS.instagram = function (c, X, Y, S, U) {
    var px = X + S * 0.04, py = Y + S * 0.08, pw = S * 0.36, ph = S * 0.84;
    trazo(c, U, 0.13);
    caja(c, px, py, pw, ph);
    c.beginPath(); c.moveTo(px, py + ph * 0.09); c.lineTo(px + pw, py + ph * 0.09); c.stroke();
    c.fillStyle = ACENTO; c.beginPath(); c.arc(px + pw * 0.20, py + ph * 0.17, S * 0.032, 0, Math.PI * 2); c.fill();
    c.fillRect(px + pw * 0.36, py + ph * 0.15, pw * 0.46, ph * 0.022);
    /* la rejilla: tres columnas, cuatro filas; las que más han funcionado, llenas */
    var gx = px + pw * 0.08, gy = py + ph * 0.27, gw = pw * 0.84, cel = gw / 3, gap = S * 0.008;
    var llenas = { 1: 1, 3: 1, 8: 1 };
    for (var i = 0; i < 12; i++) {
      var cx = gx + (i % 3) * cel, cy = gy + Math.floor(i / 3) * cel;
      if (llenas[i]) caja(c, cx + gap, cy + gap, cel - gap * 2, cel - gap * 2, ACENTO);
      else { c.fillStyle = conAlfa(ACENTO, 0.22); c.fillRect(cx + gap, cy + gap, cel - gap * 2, cel - gap * 2); }
    }
    /* los cinco agentes */
    var ax = X + S * 0.80, aw = S * 0.17, ah = S * 0.12, paso = S * 0.17, ay0 = Y + S * 0.08;
    var hubx = X + S * 0.66, huby = Y + S * 0.50;
    for (var k = 0; k < 5; k++) {
      var ay = ay0 + k * paso;
      trazo(c, U, 0.11);
      c.beginPath(); c.moveTo(hubx, huby); c.lineTo(ax, ay + ah / 2); c.stroke();
      if (k === 4) caja(c, ax, ay, aw, ah, ACENTO);
      else { trazo(c, U, 0.13); caja(c, ax, ay, aw, ah); c.fillStyle = ACENTO; c.fillRect(ax + aw * 0.18, ay + ah * 0.40, aw * 0.50, ah * 0.20); }
    }
    /* el cable del móvil al reparto, con el candado en medio */
    trazo(c, U, 0.13);
    c.beginPath(); c.moveTo(px + pw, huby); c.lineTo(hubx, huby); c.stroke();
    c.fillStyle = ACENTO; c.beginPath(); c.arc(hubx, huby, S * 0.022, 0, Math.PI * 2); c.fill();
    var lx = X + S * 0.53, lw = S * 0.11, lh = S * 0.09, ly = huby - lh * 0.30;
    trazo(c, U, 0.13);
    c.beginPath(); c.arc(lx, ly, lw * 0.32, Math.PI, 0); c.stroke();
    c.fillStyle = T.fondo; c.fillRect(lx - lw / 2, ly, lw, lh);
    caja(c, lx - lw / 2, ly, lw, lh, ACENTO);
    c.fillStyle = T.fondo; c.fillRect(lx - lw * 0.06, ly + lh * 0.30, lw * 0.12, lh * 0.40);
  };

  /* --- Vídeo con referencia: el maniquí que tú mueves, el plano que sale,
         la trayectoria de cámara que se copia y la voz que se le pone ---- */
  GRAFICOS.calco = function (c, X, Y, S, U) {
    var fw = S * 0.34, fh = S * 0.52, fy = Y + S * 0.26;
    var ax = X + S * 0.04, bx = X + S * 0.62;

    /* la trayectoria de cámara, de un plano a otro, con la cámara al final */
    trazo(c, U, 0.11);
    c.setLineDash([U * 0.34, U * 0.28]);
    c.beginPath();
    c.moveTo(ax + fw * 0.5, fy - S * 0.04);
    c.quadraticCurveTo(X + S * 0.50, Y - S * 0.02, bx + fw * 0.5, fy - S * 0.07);
    c.stroke();
    c.setLineDash([]);
    var kx = bx + fw * 0.5 - S * 0.06, ky = fy - S * 0.15;
    caja(c, kx, ky, S * 0.10, S * 0.075, ACENTO);
    poli(c, [[kx + S * 0.10, ky + S * 0.0375], [kx + S * 0.15, ky + S * 0.005],
             [kx + S * 0.15, ky + S * 0.07]], true);
    c.fillStyle = ACENTO; c.fill();

    /* el plano de referencia: un maniquí de palos, en discontinuo */
    trazo(c, U, 0.11);
    c.setLineDash([U * 0.34, U * 0.28]);
    caja(c, ax, fy, fw, fh);
    c.setLineDash([]);
    function figura(x0, relleno) {
      var cx = x0 + fw * 0.5, hy = fy + fh * 0.22, r = fw * 0.10;
      trazo(c, U, relleno ? 0.16 : 0.12);
      c.beginPath(); c.arc(cx, hy, r, 0, Math.PI * 2);
      if (relleno) { c.fillStyle = ACENTO; c.fill(); } else c.stroke();
      var cadera = fy + fh * 0.62;
      c.beginPath();
      c.moveTo(cx, hy + r); c.lineTo(cx, cadera);                       /* tronco */
      c.moveTo(cx, hy + r * 2.0); c.lineTo(cx - fw * 0.22, hy + r * 0.6); /* brazo arriba */
      c.moveTo(cx, hy + r * 2.0); c.lineTo(cx + fw * 0.20, hy + r * 3.6); /* brazo abajo */
      c.moveTo(cx, cadera); c.lineTo(cx - fw * 0.16, fy + fh * 0.92);     /* piernas */
      c.moveTo(cx, cadera); c.lineTo(cx + fw * 0.18, fy + fh * 0.90);
      c.stroke();
    }
    figura(ax, false);

    /* la flecha: la referencia entra, el plano de IA sale */
    trazo(c, U, 0.13);
    var my = fy + fh * 0.5, x1 = ax + fw + S * 0.04, x2 = bx - S * 0.04;
    c.beginPath(); c.moveTo(x1, my); c.lineTo(x2, my); c.stroke();
    poli(c, [[x2 - S * 0.04, my - S * 0.04], [x2, my], [x2 - S * 0.04, my + S * 0.04]]);
    c.stroke();

    /* el plano final: mismo gesto, ya con cuerpo */
    c.fillStyle = conAlfa(ACENTO, 0.16);
    c.fillRect(bx, fy, fw, fh);
    trazo(c, U, 0.13);
    caja(c, bx, fy, fw, fh);
    figura(bx, true);

    /* la voz: una onda bajo el plano final */
    c.fillStyle = ACENTO;
    var alturas = [0.3, 0.7, 0.45, 1, 0.6, 0.85, 0.35, 0.65, 0.25];
    var bw = fw / (alturas.length * 1.7), wy = fy + fh + S * 0.12;
    alturas.forEach(function (h, i) {
      var hh = S * 0.10 * h;
      c.fillRect(bx + i * bw * 1.7 + bw * 0.35, wy - hh / 2, bw, hh);
    });
  };

  /* --- Clientes de automatización: tres negocios, tres cuotas que caen
         cada mes en la misma hoja, y el total abajo. --------------------- */
  GRAFICOS.cuotas = function (c, X, Y, S, U) {
    var bw = S * 0.24, bh = S * 0.30, gap = S * 0.13, by = Y + S * 0.08;
    for (var i = 0; i < 3; i++) {
      var bx = X + S * 0.01 + i * (bw + gap);
      /* la tienda: toldo y puerta */
      trazo(c, U, 0.13);
      caja(c, bx, by + bh * 0.28, bw, bh * 0.72);
      poli(c, [[bx - bw * 0.08, by + bh * 0.28], [bx + bw * 0.08, by], [bx + bw * 0.92, by], [bx + bw * 1.08, by + bh * 0.28]], true);
      c.fillStyle = i === 2 ? ACENTO : conAlfa(ACENTO, 0.22); c.fill(); c.stroke();
      caja(c, bx + bw * 0.36, by + bh * 0.58, bw * 0.28, bh * 0.42, ACENTO);
      /* la cuota que baja de cada una */
      var cx = bx + bw / 2, y0 = by + bh + S * 0.03, y1 = Y + S * 0.66;
      trazo(c, U, 0.11); c.setLineDash([U * 0.3, U * 0.24]);
      c.beginPath(); c.moveTo(cx, y0); c.lineTo(cx, y1); c.stroke(); c.setLineDash([]);
      c.fillStyle = ACENTO; c.beginPath(); c.arc(cx, y0 + (y1 - y0) * (0.30 + i * 0.22), S * 0.032, 0, Math.PI * 2); c.fill();
    }
    /* la hoja donde cae todo: tres filas, una por cliente, y el total */
    var hx = X + S * 0.01, hw = S * 0.98, hy = Y + S * 0.66, hh = S * 0.28, fila = hh / 4;
    trazo(c, U, 0.13); caja(c, hx, hy, hw, hh);
    for (var k = 1; k < 4; k++) { c.beginPath(); c.moveTo(hx, hy + fila * k); c.lineTo(hx + hw, hy + fila * k); c.stroke(); }
    for (var r = 0; r < 3; r++) {
      c.fillStyle = conAlfa(ACENTO, 0.45); c.fillRect(hx + hw * 0.05, hy + fila * r + fila * 0.36, hw * 0.42, fila * 0.28);
      c.fillStyle = ACENTO; c.fillRect(hx + hw * 0.74, hy + fila * r + fila * 0.36, hw * 0.20, fila * 0.28);
    }
    c.fillStyle = ACENTO; c.fillRect(hx, hy + fila * 3, hw, fila);
  };

  /* --- Los cinco niveles: una escalera de cinco peldaños, cada uno más
         lleno, y la bandera arriba, en el quinto. ------------------------ */
  GRAFICOS.niveles = function (c, X, Y, S, U) {
    var n = 5, pw = S * 0.185, gap = S * 0.018, base = Y + S * 0.94, alto = S * 0.145;
    for (var i = 0; i < n; i++) {
      var px = X + S * 0.01 + i * (pw + gap), ph = alto * (i + 1), py = base - ph;
      if (i === n - 1) caja(c, px, py, pw, ph, ACENTO);
      else {
        c.fillStyle = conAlfa(ACENTO, 0.10 + i * 0.09); c.fillRect(px, py, pw, ph);
        trazo(c, U, 0.13); caja(c, px, py, pw, ph);
      }
      /* el número del nivel, en puntos: uno, dos, tres… */
      c.fillStyle = i === n - 1 ? T.fondo : ACENTO;
      for (var d = 0; d <= i; d++) {
        c.beginPath(); c.arc(px + pw * 0.5, base - alto * 0.5 - d * alto * 0.42, S * 0.016, 0, Math.PI * 2); c.fill();
      }
    }
    /* la subida, peldaño a peldaño */
    trazo(c, U, 0.11); c.setLineDash([U * 0.3, U * 0.24]);
    c.beginPath();
    for (var j = 0; j < n - 1; j++) {
      var cx = X + S * 0.01 + j * (pw + gap) + pw / 2, cy = base - alto * (j + 1) - S * 0.045;
      if (j === 0) c.moveTo(cx, cy); else c.lineTo(cx, cy);
    }
    c.stroke(); c.setLineDash([]);
    /* la bandera, arriba del todo */
    var fx = X + S * 0.01 + 4 * (pw + gap) + pw / 2, fy = base - alto * 5;
    trazo(c, U, 0.13);
    c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - S * 0.17); c.stroke();
    poli(c, [[fx, fy - S * 0.17], [fx - S * 0.11, fy - S * 0.135], [fx, fy - S * 0.10]], true);
    c.fillStyle = ACENTO; c.fill();
  };

  /* --- Cuatro proyectos: el presupuesto en PDF, la app, la web antes y
         después, y el agente con su memoria. Cuatro entregables. --------- */
  GRAFICOS.cuatro = function (c, X, Y, S, U) {
    var w = S * 0.46, h = S * 0.44, gx = S * 0.08, gy = S * 0.08;
    var x1 = X, x2 = X + w + gx, y1 = Y + S * 0.02, y2 = y1 + h + gy;
    trazo(c, U, 0.13);
    /* 1 · el presupuesto: una hoja con líneas y el total */
    var dx = x1 + w * 0.22, dw = w * 0.56;
    poli(c, [[dx, y1], [dx + dw * 0.72, y1], [dx + dw, y1 + h * 0.20], [dx + dw, y1 + h], [dx, y1 + h]], true); c.stroke();
    c.fillStyle = conAlfa(ACENTO, 0.45);
    [0.32, 0.45, 0.58].forEach(function (f) { c.fillRect(dx + dw * 0.14, y1 + h * f, dw * 0.72, h * 0.05); });
    c.fillStyle = ACENTO; c.fillRect(dx + dw * 0.46, y1 + h * 0.76, dw * 0.40, h * 0.11);
    /* 2 · la app: una ventana con barra lateral y tarjetas */
    trazo(c, U, 0.13); caja(c, x2, y1, w, h);
    c.beginPath(); c.moveTo(x2, y1 + h * 0.16); c.lineTo(x2 + w, y1 + h * 0.16); c.stroke();
    c.fillStyle = conAlfa(ACENTO, 0.22); c.fillRect(x2, y1 + h * 0.16, w * 0.26, h * 0.84);
    c.fillStyle = ACENTO; c.fillRect(x2 + w * 0.34, y1 + h * 0.28, w * 0.26, h * 0.26);
    c.fillStyle = conAlfa(ACENTO, 0.45); c.fillRect(x2 + w * 0.66, y1 + h * 0.28, w * 0.26, h * 0.26);
    c.fillRect(x2 + w * 0.34, y1 + h * 0.64, w * 0.58, h * 0.07); c.fillRect(x2 + w * 0.34, y1 + h * 0.79, w * 0.38, h * 0.07);
    /* 3 · la web: dos móviles lado a lado, el viejo en discontinuo */
    var mw = w * 0.34, mh = h;
    trazo(c, U, 0.11); c.setLineDash([U * 0.3, U * 0.24]); caja(c, x1 + w * 0.06, y2, mw, mh); c.setLineDash([]);
    c.fillStyle = conAlfa(ACENTO, 0.25);
    [0.14, 0.26, 0.38, 0.50].forEach(function (f) { c.fillRect(x1 + w * 0.06 + mw * 0.14, y2 + mh * f, mw * 0.72, mh * 0.045); });
    trazo(c, U, 0.13); caja(c, x1 + w * 0.60, y2, mw, mh);
    c.fillStyle = ACENTO; c.fillRect(x1 + w * 0.60 + mw * 0.14, y2 + mh * 0.12, mw * 0.72, mh * 0.30);
    c.fillStyle = conAlfa(ACENTO, 0.45); c.fillRect(x1 + w * 0.60 + mw * 0.14, y2 + mh * 0.52, mw * 0.72, mh * 0.05);
    c.fillStyle = ACENTO; c.fillRect(x1 + w * 0.60 + mw * 0.14, y2 + mh * 0.70, mw * 0.46, mh * 0.10);
    trazo(c, U, 0.11);
    var ay = y2 + mh * 0.5, a0 = x1 + w * 0.06 + mw + w * 0.035, a1 = x1 + w * 0.60 - w * 0.035;
    c.beginPath(); c.moveTo(a0, ay); c.lineTo(a1, ay); c.stroke();
    poli(c, [[a1 - S * 0.025, ay - S * 0.025], [a1, ay], [a1 - S * 0.025, ay + S * 0.025]]); c.stroke();
    /* 4 · el agente que recuerda: el nodo y sus recuerdos, uno recién guardado */
    var ox = x2 + w * 0.5, oy = y2 + h * 0.5, R = h * 0.40;
    [[-0.9, -0.55], [0.9, -0.5], [-0.75, 0.75], [0.85, 0.7], [0, -1]].forEach(function (d, i) {
      var qx = ox + d[0] * R, qy = oy + d[1] * R;
      trazo(c, U, 0.10); c.beginPath(); c.moveTo(ox, oy); c.lineTo(qx, qy); c.stroke();
      c.beginPath(); c.arc(qx, qy, S * 0.030, 0, Math.PI * 2);
      if (i === 4) { c.fillStyle = ACENTO; c.fill(); } else { c.fillStyle = T.fondo; c.fill(); c.stroke(); }
    });
    c.fillStyle = ACENTO; c.beginPath(); c.arc(ox, oy, S * 0.060, 0, Math.PI * 2); c.fill();
  };

  /* --- Modelo en 2K y upscaler: el retrato pequeño, a bloques, que se
         amplía a uno grande y limpio. ------------------------------------ */
  GRAFICOS.ampliar = function (c, X, Y, S, U) {
    function retrato(x, y, w, h, fino) {
      c.fillStyle = T.fondo; c.fillRect(x, y, w, h);
      c.fillStyle = conAlfa(ACENTO, fino ? 0.14 : 0.22); c.fillRect(x, y, w, h);
      trazo(c, U, fino ? 0.15 : 0.11); caja(c, x, y, w, h);
      var cx = x + w / 2;
      c.fillStyle = ACENTO;
      if (fino) {
        c.beginPath(); c.arc(cx, y + h * 0.36, w * 0.19, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.moveTo(x + w * 0.14, y + h); c.quadraticCurveTo(cx, y + h * 0.42, x + w * 0.86, y + h); c.closePath(); c.fill();
      } else {
        var q = w / 6;   /* la versión pequeña, a bloques */
        [[2, 1], [3, 1], [2, 2], [3, 2], [2, 3], [3, 3], [1, 4], [2, 4], [3, 4], [4, 4], [1, 5], [2, 5], [3, 5], [4, 5]].forEach(function (p) {
          c.fillRect(x + p[0] * q, y + h * 0.10 + p[1] * q, q * 0.92, q * 0.92);
        });
      }
    }
    var sw = S * 0.26, sh = sw * 4 / 3, sx = X + S * 0.02, sy = Y + S * 0.60;
    var bw = S * 0.54, bh = bw * 4 / 3, bx = X + S * 0.43, by = Y + S * 0.10;
    /* las guías de ampliación, de esquina a esquina */
    trazo(c, U, 0.10); c.setLineDash([U * 0.3, U * 0.24]);
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(bx, by); c.moveTo(sx + sw, sy + sh); c.lineTo(bx + bw, by + bh); c.stroke();
    c.setLineDash([]);
    retrato(bx, by, bw, bh, true);
    retrato(sx, sy, sw, sh, false);
    /* las marcas de encuadre del grande */
    trazo(c, U, 0.15);
    var m = S * 0.05, o = S * 0.03;
    [[bx - o, by - o, 1, 1], [bx + bw + o, by - o, -1, 1], [bx - o, by + bh + o, 1, -1], [bx + bw + o, by + bh + o, -1, -1]].forEach(function (k) {
      c.beginPath(); c.moveTo(k[0] + k[2] * m, k[1]); c.lineTo(k[0], k[1]); c.lineTo(k[0], k[1] + k[3] * m); c.stroke();
    });
    /* la flecha que sube */
    var fx = X + S * 0.15, fy = Y + S * 0.50;
    trazo(c, U, 0.15);
    c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - S * 0.26); c.stroke();
    poli(c, [[fx - S * 0.055, fy - S * 0.20], [fx, fy - S * 0.26], [fx + S * 0.055, fy - S * 0.20]]); c.stroke();
  };

  /* --- YouTube: tu canal arriba, los cinco agentes debajo ---------------
     El reproductor con su botón y su barra es el canal. De él cuelgan los
     cinco agentes en fila; el quinto, lleno, es el de los vídeos virales:
     lleva encima las barras que suben. */
  GRAFICOS.youtube = function (c, X, Y, S, U) {
    var pw = S * 0.74, ph = pw * 9 / 16, px = X + (S - pw) / 2, py = Y + S * 0.05;
    c.fillStyle = conAlfa(ACENTO, 0.14); c.fillRect(px, py, pw, ph);
    trazo(c, U, 0.14); caja(c, px, py, pw, ph);
    /* el botón */
    var cx = px + pw / 2, cy = py + ph * 0.44, t = S * 0.075;
    poli(c, [[cx - t * 0.75, cy - t], [cx + t, cy], [cx - t * 0.75, cy + t]], true);
    c.fillStyle = ACENTO; c.fill();
    /* la barra de progreso */
    var by = py + ph * 0.86, bx = px + pw * 0.07, bw = pw * 0.86;
    c.fillStyle = conAlfa(ACENTO, 0.30); c.fillRect(bx, by, bw, S * 0.014);
    c.fillStyle = ACENTO; c.fillRect(bx, by, bw * 0.42, S * 0.014);
    c.beginPath(); c.arc(bx + bw * 0.42, by + S * 0.007, S * 0.018, 0, Math.PI * 2); c.fill();
    /* el reparto: un tronco y cinco ramas */
    var ty = py + ph, ry = Y + S * 0.62, ay = Y + S * 0.70, aw = S * 0.14, ah = S * 0.14;
    var hueco = (S - aw * 5) / 4;
    trazo(c, U, 0.11);
    c.beginPath(); c.moveTo(cx, ty); c.lineTo(cx, ry);
    c.moveTo(X + aw / 2, ry); c.lineTo(X + S - aw / 2, ry); c.stroke();
    for (var k = 0; k < 5; k++) {
      var ax = X + k * (aw + hueco);
      trazo(c, U, 0.11);
      c.beginPath(); c.moveTo(ax + aw / 2, ry); c.lineTo(ax + aw / 2, ay); c.stroke();
      if (k === 4) {
        caja(c, ax, ay, aw, ah, ACENTO);
        /* dentro, las barras que suben */
        c.fillStyle = T.fondo;
        for (var j = 0; j < 3; j++) {
          var bh = ah * (0.22 + j * 0.20);
          c.fillRect(ax + aw * (0.20 + j * 0.23), ay + ah * 0.82 - bh, aw * 0.15, bh);
        }
      } else {
        trazo(c, U, 0.13); caja(c, ax, ay, aw, ah);
        c.fillStyle = ACENTO;
        c.fillRect(ax + aw * 0.20, ay + ah * 0.34, aw * 0.60, ah * 0.11);
        c.fillRect(ax + aw * 0.20, ay + ah * 0.58, aw * 0.36, ah * 0.11);
      }
    }
  };

  /* --- Roadmap de enero: los días de diciembre con las tres casillas
         hechas, y el pico de enero con la marca del que llega listo justo
         antes y la del que empieza, punteada, después. ------------------ */
  GRAFICOS.roadmap = function (c, X, Y, S, U) {
    var base = Y + S * 0.86, x0 = X + S * 0.02, xm = X + S * 0.44, x1 = X + S * 0.98;

    /* el eje y el corte entre los dos meses */
    trazo(c, U, 0.13);
    c.beginPath(); c.moveTo(x0, base); c.lineTo(x1, base); c.stroke();
    trazo(c, U, 0.09); c.setLineDash([U * 0.3, U * 0.24]);
    c.beginPath(); c.moveTo(xm, Y + S * 0.10); c.lineTo(xm, base); c.stroke();
    c.setLineDash([]);

    /* diciembre: tres casillas apiladas y marcadas (proceso, agente, propuesta) */
    var cw = S * 0.13, gap = S * 0.05, cx = x0 + S * 0.05;
    for (var i = 0; i < 3; i++) {
      var cy = base - S * 0.08 - (i + 1) * cw - i * gap;
      trazo(c, U, 0.13); caja(c, cx, cy, cw, cw, i === 2 ? ACENTO : null);
      trazo(c, U, 0.15); c.strokeStyle = i === 2 ? T.fondo : ACENTO;
      poli(c, [[cx + cw * 0.22, cy + cw * 0.52], [cx + cw * 0.42, cy + cw * 0.72], [cx + cw * 0.78, cy + cw * 0.30]]);
      c.stroke();
      c.fillStyle = conAlfa(ACENTO, 0.45);
      c.fillRect(cx + cw + S * 0.04, cy + cw * 0.38, S * (0.14 - i * 0.02), cw * 0.24);
    }

    /* enero: el presupuesto que sube y cae */
    var px = xm + S * 0.22, py = Y + S * 0.16;
    c.beginPath();
    c.moveTo(xm, base - S * 0.04);
    c.bezierCurveTo(xm + S * 0.12, base - S * 0.06, px - S * 0.08, py, px, py);
    c.bezierCurveTo(px + S * 0.08, py, x1 - S * 0.10, base - S * 0.10, x1, base - S * 0.12);
    c.lineTo(x1, base); c.lineTo(xm, base); c.closePath();
    c.fillStyle = conAlfa(ACENTO, 0.16); c.fill();
    trazo(c, U, 0.13);
    c.beginPath();
    c.moveTo(xm, base - S * 0.04);
    c.bezierCurveTo(xm + S * 0.12, base - S * 0.06, px - S * 0.08, py, px, py);
    c.bezierCurveTo(px + S * 0.08, py, x1 - S * 0.10, base - S * 0.10, x1, base - S * 0.12);
    c.stroke();

    /* tú, justo antes del pico: marca llena; los demás, después y punteada */
    var tx = xm + S * 0.06, ox = x1 - S * 0.12;
    trazo(c, U, 0.13);
    c.beginPath(); c.moveTo(tx, base); c.lineTo(tx, Y + S * 0.08); c.stroke();
    c.fillStyle = ACENTO; c.beginPath(); c.arc(tx, Y + S * 0.08, S * 0.035, 0, Math.PI * 2); c.fill();
    c.setLineDash([U * 0.3, U * 0.24]); c.globalAlpha = 0.55;
    c.beginPath(); c.moveTo(ox, base); c.lineTo(ox, Y + S * 0.50); c.stroke();
    c.beginPath(); c.arc(ox, Y + S * 0.50 - S * 0.035, S * 0.035, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]); c.globalAlpha = 1;
  };

  /* --- Reels que se montan solos: la frase que escribes, con su cursor,
         y el móvil con el reel ya hecho; debajo, la voz con la palabra
         que suena marcada en el subtítulo. ----------------------------- */
  GRAFICOS.reelsolo = function (c, X, Y, S, U) {
    /* lo que escribes: una caja con una línea y el cursor */
    var bx = X, by = Y + S * 0.10, bw = S * 0.38, bh = S * 0.20;
    trazo(c, U, 0.13); caja(c, bx, by, bw, bh);
    c.fillStyle = conAlfa(ACENTO, 0.5);
    c.fillRect(bx + S * 0.04, by + bh * 0.42, S * 0.20, bh * 0.16);
    c.fillStyle = ACENTO;
    c.fillRect(bx + S * 0.27, by + bh * 0.26, S * 0.022, bh * 0.48);

    /* la voz que sale de ahí, con el tramo que está sonando */
    var altos = [0.05, 0.11, 0.17, 0.09, 0.20, 0.14, 0.07, 0.12, 0.05];
    var my = Y + S * 0.62;
    altos.forEach(function (a, k) {
      c.fillStyle = k > 2 && k < 6 ? ACENTO : conAlfa(ACENTO, 0.38);
      c.fillRect(bx + k * S * 0.043, my - S * a / 2, S * 0.024, S * a);
    });
    trazo(c, U, 0.11);
    c.beginPath(); c.moveTo(bx + bw / 2, by + bh + S * 0.05); c.lineTo(bx + bw / 2, my - S * 0.16); c.stroke();
    poli(c, [[bx + bw / 2 - S * 0.03, my - S * 0.19], [bx + bw / 2, my - S * 0.155], [bx + bw / 2 + S * 0.03, my - S * 0.19]]); c.stroke();
    c.beginPath(); c.moveTo(bx + bw + S * 0.03, my); c.lineTo(X + S * 0.50, my); c.stroke();
    poli(c, [[X + S * 0.47, my - S * 0.03], [X + S * 0.505, my], [X + S * 0.47, my + S * 0.03]]); c.stroke();

    /* el móvil con el reel montado */
    var px = X + S * 0.55, py = Y + S * 0.02, pw = S * 0.45, ph = S * 0.94;
    trazo(c, U, 0.15); caja(c, px, py, pw, ph);
    c.fillStyle = conAlfa(ACENTO, 0.16); c.fillRect(px + S * 0.03, py + S * 0.03, pw - S * 0.06, ph - S * 0.06);
    c.fillStyle = conAlfa(ACENTO, 0.5);
    c.fillRect(px + pw * 0.16, py + ph * 0.15, pw * 0.68, ph * 0.055);
    c.fillRect(px + pw * 0.26, py + ph * 0.235, pw * 0.48, ph * 0.055);
    c.fillStyle = ACENTO; c.fillRect(px + pw * 0.16, py + ph * 0.33, pw * 0.68, ph * 0.12);
    /* gráfico que crece dentro del reel */
    [0.07, 0.11, 0.16].forEach(function (a, k) {
      c.fillStyle = k === 2 ? ACENTO : conAlfa(ACENTO, 0.5);
      c.fillRect(px + pw * (0.22 + k * 0.21), py + ph * 0.68 - ph * a, pw * 0.14, ph * a);
    });
    /* subtítulo de tres palabras, con una encendida */
    [[0.14, 0.20], [0.38, 0.27], [0.69, 0.17]].forEach(function (f, k) {
      c.fillStyle = k === 1 ? ACENTO : conAlfa(ACENTO, 0.38);
      c.fillRect(px + pw * f[0], py + ph * 0.78, pw * f[1], ph * 0.045);
    });
  };

  /* --- Motor de vídeo: tres carpetas que entran en un bloque de cuatro
         piezas, y el reel que sale por el otro lado. --------------------- */
  GRAFICOS.motor = function (c, X, Y, S, U) {
    [0.08, 0.40, 0.72].forEach(function (f, k) {          /* las carpetas */
      var x = X, y = Y + S * f, w = S * 0.23, h = S * 0.17;
      trazo(c, U, 0.13);
      poli(c, [[x, y], [x + w * 0.42, y], [x + w * 0.54, y + h * 0.2], [x + w, y + h * 0.2], [x + w, y + h], [x, y + h]], true);
      if (k === 1) { c.fillStyle = conAlfa(ACENTO, 0.3); c.fill(); }
      c.stroke();
      c.beginPath(); c.moveTo(x + w + S * 0.02, y + h * 0.6); c.lineTo(X + S * 0.32, Y + S * 0.485); c.stroke();
    });
    var mx = X + S * 0.34, my = Y + S * 0.325, l = S * 0.15, e = S * 0.02;
    [0, 1, 2, 3].forEach(function (k) {                   /* las cuatro piezas */
      var x = mx + (k % 2) * (l + e), y = my + (k > 1 ? l + e : 0);
      caja(c, x, y, l, l, k === 0 || k === 3 ? ACENTO : conAlfa(ACENTO, 0.38));
    });
    trazo(c, U, 0.13);
    c.beginPath(); c.moveTo(X + S * 0.68, Y + S * 0.485); c.lineTo(X + S * 0.735, Y + S * 0.485); c.stroke();
    var px = X + S * 0.75, py = Y + S * 0.24, pw = S * 0.25, ph = S * 0.49;
    trazo(c, U, 0.15); caja(c, px, py, pw, ph);           /* el reel */
    poli(c, [[px + pw * 0.35, py + ph * 0.36], [px + pw * 0.72, py + ph * 0.48], [px + pw * 0.35, py + ph * 0.60]], true);
    c.fillStyle = ACENTO; c.fill();
    c.fillStyle = conAlfa(ACENTO, 0.5); c.fillRect(px + pw * 0.2, py + ph * 0.78, pw * 0.6, ph * 0.05);
  };

  /* --- Anuncio para un negocio: la tienda del barrio, con su toldo, y el
         anuncio en marcha dentro del escaparate. ------------------------- */
  GRAFICOS.anuncio = function (c, X, Y, S, U) {
    var x = X + S * 0.06, w = S * 0.88, y = Y + S * 0.14, h = S * 0.72, t = S * 0.17, n = 6;
    for (var k = 0; k < n; k++) {                         /* el toldo */
      var a = x + w * k / n;
      poli(c, [[a, y], [a + w / n, y], [a + w / n, y + t], [a + w / n / 2, y + t * 1.3], [a, y + t]], true);
      c.fillStyle = k % 2 ? conAlfa(ACENTO, 0.25) : ACENTO; c.fill();
    }
    trazo(c, U, 0.15);
    c.beginPath(); c.moveTo(x + S * 0.03, y + t * 1.3); c.lineTo(x + S * 0.03, y + h);
    c.lineTo(x + w - S * 0.03, y + h); c.lineTo(x + w - S * 0.03, y + t * 1.3); c.stroke();
    var px = x + S * 0.10, py = y + S * 0.30, pw = S * 0.44, ph = S * 0.30;
    trazo(c, U, 0.13); caja(c, px, py, pw, ph, conAlfa(ACENTO, 0.16));   /* el anuncio */
    c.strokeRect(px, py, pw, ph);
    poli(c, [[px + pw * 0.40, py + ph * 0.26], [px + pw * 0.66, py + ph * 0.50], [px + pw * 0.40, py + ph * 0.74]], true);
    c.fillStyle = ACENTO; c.fill();
    trazo(c, U, 0.13);                                    /* la puerta */
    c.strokeRect(x + S * 0.61, y + S * 0.30, S * 0.18, h - S * 0.30);
    c.fillStyle = ACENTO; c.fillRect(x + S * 0.64, y + S * 0.50, S * 0.025, S * 0.06);
  };

  function grafico(c, r, x, y, w, h, U) {
    var dibujo = GRAFICOS[(r.portada || {}).grafico];
    if (!dibujo) return;
    var S = Math.min(w * 0.98, h * 1.04);
    dibujo(c, x + (w - S) / 2, y + (h - S) / 2, S, U);
    c.setLineDash([]);
    c.globalAlpha = 1;
  }

  /* ------------------------------------------------------------------ */
  /* Portada                                                             */
  /* ------------------------------------------------------------------ */

  function dibuja(canvas, r, autorId, escala) {
    var s = escala || 1;
    var W = Math.round(LIENZO.w * s), H = Math.round(LIENZO.h * s);
    var P = r.portada || {};
    var autor = AUTORES.filter(function (a) { return a.id === autorId; })[0] || AUTORES[0];

    ACENTO = P.color || T.naranja;

    canvas.width = W; canvas.height = H;
    var c = canvas.getContext('2d');
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';

    var M = W * 0.085;
    var U = W * 0.030;
    var CW = W - M * 2;
    var cx = W / 2;

    /* fondo */
    c.fillStyle = T.fondo;
    c.fillRect(0, 0, W, H);

    /* lomo */
    var lomo = W * 0.024;
    c.fillStyle = T.lomo;
    c.fillRect(0, 0, lomo, H);
    c.fillStyle = T.borde;
    c.fillRect(lomo, 0, Math.max(1, W * 0.0014), H);

    /* --- colección, arriba a la derecha --- */
    var col = (P.coleccion || 'RECURSO').toUpperCase();
    var cCuerpo = U * 0.70, cTr = U * 0.15;
    c.font = '600 ' + cCuerpo + 'px ' + MONO;
    var cw = anchoTracked(c, col, cTr) + U * 1.4;
    var ch = cCuerpo * 2.2;
    c.fillStyle = T.titulo;
    c.fillRect(W - M - cw, M * 0.72, cw, ch);
    c.fillStyle = T.fondo;
    dibujaTracked(c, col, W - M - cw + U * 0.5, M * 0.72 + ch * 0.68, cTr);

    /* --- título en tres alturas --- */
    var y = H * 0.115;

    if (P.prefijo) {
      var sPre = encaja(c, P.prefijo.toUpperCase(), '800', U * 1.62, CW, U * 0.9);
      c.fillStyle = T.titulo;
      c.textAlign = 'center';
      c.fillText(P.prefijo.toUpperCase(), cx, y + sPre);
      y += sPre * 1.28;
    }

    if (P.destacado) {
      var des = encajaMulti(c, P.destacado.toUpperCase(), '800', U * 3.15, CW, U * 1.25, 2);
      c.fillStyle = ACENTO;
      c.textAlign = 'center';
      if ('letterSpacing' in c) c.letterSpacing = '-0.03em';
      des.lineas.forEach(function (l, i) {
        c.fillText(l, cx, y + des.size * (1 + i * 1.06));
      });
      if ('letterSpacing' in c) c.letterSpacing = '0px';
      y += des.size * (1 + (des.lineas.length - 1) * 1.06) + des.size * 0.20;
    }

    if (P.resto) {
      var res = encajaMulti(c, P.resto.toUpperCase(), '800', U * 1.95, CW, U * 0.95, 2);
      c.fillStyle = T.titulo;
      c.textAlign = 'center';
      res.lineas.forEach(function (l, i) {
        c.fillText(l, cx, y + res.size * (1 + i * 1.12));
      });
      y += res.size * (1 + (res.lineas.length - 1) * 1.12) + res.size * 0.24;
    }
    c.textAlign = 'left';

    /* --- banda inferior con la promesa --- */
    var lineas = (P.promesa || '').split('\n').filter(Boolean);
    var pCuerpo = U * 0.92, pLh = pCuerpo * 1.5;
    var bandaAlto = lineas.length ? pLh * lineas.length + U * 2.1 : 0;
    var bandaY = H - bandaAlto - H * 0.022;

    if (lineas.length) {
      c.fillStyle = ACENTO;
      c.fillRect(0, bandaY, W, bandaAlto);
      c.fillStyle = T.fondo;
      lineas.forEach(function (linea, i) {
        var ps = trozos(linea.toUpperCase());
        var cuerpo = pCuerpo;
        while (anchoTrozos(c, ps, cuerpo) > CW && cuerpo > U * 0.4) cuerpo -= 1;
        dibujaTrozos(c, ps, cx - anchoTrozos(c, ps, cuerpo) / 2,
                     bandaY + U * 1.35 + i * pLh + cuerpo * 0.8, cuerpo);
      });
    }

    /* --- firma del autor, entre filetes --- */
    var aCuerpo = U * 0.95, aTr = U * 0.26;
    var aY = bandaY - U * 2.6;
    c.font = '600 ' + aCuerpo + 'px ' + SANS;
    var nombre = autor.nombre.toUpperCase();
    var aw = anchoTracked(c, nombre, aTr);
    c.fillStyle = T.titulo;
    centraTracked(c, nombre, cx, aY, aTr);

    c.fillStyle = T.tenue;
    var filete = (CW - aw) / 2 - U * 1.4;
    if (filete > U) {
      var fy = aY - aCuerpo * 0.32;
      var grosor = Math.max(1, W * 0.0022);
      c.fillRect(M, fy, filete, grosor);
      c.fillRect(W - M - filete, fy, filete, grosor);
    }

    /* --- gráfico, en el hueco entre el título y la firma --- */
    var gY = y + U * 1.25;
    var gAlto = (aY - U * 1.3) - gY;
    if (gAlto > U * 3) grafico(c, r, M + U * 0.8, gY, CW - U * 1.6, gAlto, U);

    return canvas;
  }

  /* ------------------------------------------------------------------ */
  /* Fuentes y descarga                                                  */
  /* ------------------------------------------------------------------ */

  var promesaFuentes = null;

  function listo() {
    if (promesaFuentes) return promesaFuentes;
    if (!document.fonts) return (promesaFuentes = Promise.resolve());

    promesaFuentes = Promise.all([
      document.fonts.load('800 100px Inter'),
      document.fonts.load('700 40px Inter'),
      document.fonts.load('600 40px Inter'),
      document.fonts.load('500 40px Inter'),
      document.fonts.load('600 20px "JetBrains Mono"')
    ]).then(function () { return document.fonts.ready; });

    return promesaFuentes;
  }

  function descarga(r, autorId) {
    return listo().then(function () {
      var canvas = document.createElement('canvas');
      dibuja(canvas, r, autorId, 2);   /* x2: aguanta impresión y pantalla densa */

      return new Promise(function (resolve) {
        canvas.toBlob(function (blob) {
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = 'portada-' + r.slug + '-' + autorId + '.png';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
          resolve();
        }, 'image/png');
      });
    });
  }

  global.RacksPortadas = {
    AUTORES: AUTORES,
    LIENZO: LIENZO,
    dibuja: dibuja,
    descarga: descarga,
    listo: listo
  };
})(window);
