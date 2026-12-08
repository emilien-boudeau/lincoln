/* Lincoln : affiche le brief du jour pour les actions choisies (enregistrées sur l'appareil). */
(function () {
  "use strict";
  var CLE = "lincoln.mesActions";
  var vue = document.getElementById("vue");
  var catalogue = [], parId = {}, index = { jours: [] }, briefs = {};
  var mes = lireMes();

  function lireMes() { try { var v = JSON.parse(localStorage.getItem(CLE)); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function ecrireMes() { try { localStorage.setItem(CLE, JSON.stringify(mes)); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function json(url) { return fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function brief(jour) { return briefs[jour] || (briefs[jour] = json("data/jours/" + jour + ".json").catch(function () { return null; })); }

  var JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  function dateJour(iso) { var p = iso.split("-"), d = new Date(+p[0], p[1] - 1, +p[2]); return JOURS[d.getDay()] + " " + d.getDate() + " " + MOIS[d.getMonth()]; }
  var JC = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."], MC = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  function dateCourte(iso) { var p = iso.split("-"), d = new Date(+p[0], p[1] - 1, +p[2]); return JC[d.getDay()] + " " + d.getDate() + " " + MC[d.getMonth()]; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function ilya(iso) {
    var h = Math.round((Date.now() - new Date(iso).getTime()) / 3600000);
    return h < 1 ? "il y a moins d'1 h" : h < 48 ? "il y a " + h + " h" : "il y a " + Math.round(h / 24) + " j";
  }
  function dateActu(x) {
    if (x.date) return x.date;
    var d = (x.sources || []).map(function (s) { return s.date; }).filter(Boolean).sort();
    return d[d.length - 1];
  }
  function heure(iso) { var d = new Date(iso); return d.getHours() + " h " + String(d.getMinutes()).padStart(2, "0"); }
  function nombre(n, dec) { return n.toLocaleString("fr-FR", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function prix(e) {
    if (e.prix == null) return "";
    var dev = { EUR: " €", USD: " $", GBP: " £", CHF: " CHF" }[e.devise] || (e.devise ? " " + e.devise : "");
    return nombre(e.prix, 2) + dev;
  }
  function variation(e) {
    if (e.variation == null) return "";
    var v = e.variation;
    return '<span class="chg ' + (v >= 0 ? "up" : "dn") + '">' + (v > 0 ? "+" : v < 0 ? "−" : "") + nombre(Math.abs(v), 1) + " %</span>";
  }
  /* note sur 100 : 50 = neutre */
  function sens(n) { return n >= 54 ? "pos" : n <= 46 ? "neg" : ""; }
  function noteTxt(n) { return String(n); }
  function barre(n) {
    var g = Math.min(n, 50), l = Math.abs(n - 50);
    return '<div class="jauge ' + sens(n) + '" aria-hidden="true"><i class="rempli" style="left:' + g + "%;width:" + l + '%"></i><i class="milieu"></i><i class="curseur" style="left:' + n + '%"></i></div>';
  }
  function logo(a) {
    return '<div class="logo' + (a.code.length > 3 ? " long" : "") + '" style="--lc:' + esc(a.couleur) + '" aria-hidden="true">' + esc(a.code) + "</div>";
  }
  /* en-tête de page : logo à gauche, sous-titre et grand titre à droite */
  function tete(sous, titre) {
    return '<header class="tete"><img class="tete-logo" src="icon.svg" alt="Lincoln" width="54" height="54"><div><div class="d">' + sous + "</div><h1>" + titre + "</h1></div></header>";
  }
  function infos(a, e) { var p = prix(e || {}); return esc(a.code) + (p ? " · " + p : " · " + esc(a.place)); }
  function sourcesCourt(actu) {
    var noms = [];
    actu.sources.forEach(function (s) { if (s.source && noms.indexOf(s.source) < 0) noms.push(s.source); });
    var d = dateActu(actu);
    return esc(noms.slice(0, 2).join(" · ")) + (d ? " · " + ilya(d) : "");
  }

  /* ---------- vues ---------- */
  function vAujourdhui() {
    var dernier = index.jours[0];
    var entete = function (sous) { return tete(sous, "Ma bourse du jour"); };
    if (!mes.length) {
      return entete("Bienvenue") +
        '<p class="intro">Chaque matin, Lincoln résume en une phrase les nouvelles parues depuis la veille au soir sur tes actions et leur donne une note sur 100 : plus elle est proche de 100, plus la nouvelle est bonne pour le cours. Pas de nouvelle ? Rien ne s\'affiche.</p>' +
        '<div class="empty" style="padding-top:6vh"><div class="ec">📈</div><b>Choisis tes actions</b><span>Sélectionne dans la bibliothèque les entreprises que tu suis. Ton choix reste sur cet appareil.</span><a class="btn" href="#actions">Choisir mes actions</a></div>';
    }
    if (!dernier) {
      return entete("Bientôt") + '<div class="empty"><div class="ec">🌅</div><b>Premier brief demain matin</b><span>Lincoln prépare l\'actualité de tes actions chaque matin à 7 h.</span></div>';
    }
    return brief(dernier).then(function (b) {
      if (!b) return entete(cap(dateJour(dernier))) + '<div class="empty"><div class="ec">⚠️</div><b>Brief indisponible</b><span>Réessaie dans quelques instants.</span></div>';
      var label = cap(dateJour(b.jour)) + " · mis à jour à " + heure(b.genere_le);
      var avec = mes.filter(function (id) { return parId[id] && b.actions[id] && b.actions[id].actu; });
      avec.sort(function (x, y) { return Math.abs(b.actions[y].actu.note - 50) - Math.abs(b.actions[x].actu.note - 50); });
      var vieux = Date.now() - new Date(b.genere_le).getTime() > 36 * 3600000;
      var alerte = vieux ? '<div class="sum">Dernière mise à jour ' + ilya(b.genere_le) + ". Le prochain brief arrive demain matin.</div>" : "";
      if (!avec.length) {
        return entete(label) + alerte + '<div class="empty"><div class="ec">☕</div><b>Rien de neuf ce matin</b><span>Aucune nouvelle sur ' + (mes.length > 1 ? "tes " + mes.length + " actions" : "ton action") + ' depuis hier soir. Les jours précédents sont dans l\'<a href="#historique">historique</a> ; prochaine mise à jour demain à 7 h.</span></div>';
      }
      var n = avec.length, t = mes.length;
      var resume = '<p class="resume"><b>' + n + " nouvelle" + (n > 1 ? "s" : "") + "</b> sur " + (t > 1 ? "tes " + t + " actions" : "ton action") + "</p>";
      return entete(label) + alerte + resume + '<div class="list">' + avec.map(function (id) { return carte(parId[id], b.actions[id], b.jour); }).join("") + "</div>";
    });
  }

  /* carte compacte : en-tête (pastille, nom, note), résumé sur 2 lignes, puis cours et source */
  var ICO_COURS = '<svg class="ico-cours" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 12.5l3.5-4 3 2.5L14 4.5"/><path d="M10.5 4.5H14V8"/></svg>';
  function carte(a, e, jour) {
    var x = e.actu, s = sens(x.note), p = prix(e);
    return '<a class="box card" href="#actu/' + encodeURIComponent(a.id) + "/" + jour + '">' +
      '<div class="row">' + logo(a) + '<div class="nm"><b>' + esc(a.nom) + "</b></div>" +
      '<span class="note ' + s + '" title="' + esc(x.libelle) + '"><b>' + noteTxt(x.note) + "</b>/100</span></div>" +
      '<div class="txt">' + esc(x.resume) + "</div>" +
      '<div class="pied">' + (p ? '<span class="px">' + ICO_COURS + esc(p) + "</span>" : "") + '<span class="src">' + sourcesCourt(x) + "</span></div></a>";
  }

  function vDetail(id, jour) {
    var a = parId[id];
    return brief(jour).then(function (b) {
      var e = b && b.actions[id];
      if (!a || !e || !e.actu) return '<button class="back" data-retour>‹ Retour</button><div class="empty"><b>Nouvelle introuvable</b></div>';
      var x = e.actu, s = sens(x.note);
      return '<button class="back" data-retour>‹ Retour</button>' +
        '<div class="row dh">' + logo(a) + '<div class="nm"><div class="l1"><b>' + esc(a.nom) + "</b>" + (prix(e) ? '<span class="dh-px">' + ICO_COURS + esc(prix(e)) + "</span>" : "") + "</div>" +
          '<span class="seance">' + (e.variation != null ? variation(e) + (e.seance ? " · séance du " + dateCourte(e.seance) : " · dernière séance") : esc(a.place)) + "</span></div></div>" +
        '<div class="box big ' + s + '"><div class="k">Note de la nouvelle</div><div class="score"><b>' + noteTxt(x.note) + "</b><span>/ 100 · " + esc(x.libelle) + "</span></div>" + barre(x.note) +
        '<div class="scale"><span>0 très négatif</span><span>50 neutre</span><span>100 très positif</span></div></div>' +
        '<div class="box sec"><h3>En bref · ' + dateJour(jour) + '</h3><p style="margin-bottom:8px">' + esc(x.resume) + "</p>" + (x.points.length ? "<ul>" + x.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>" : "") + "</div>" +
        '<div class="box sec"><h3>Pourquoi cette note</h3><p>' + esc(x.pourquoi) + "</p></div>" +
        '<div class="box sec srcs"><h3>Sources</h3>' + x.sources.map(function (src) {
          return '<a href="' + esc(src.url) + '" target="_blank" rel="noopener">' + esc(src.titre) + "<small>" + esc(src.source) + (src.date ? " · " + ilya(src.date) : "") + "</small></a>";
        }).join("") + "</div>" +
        '<a class="box lien-fiche" href="#fiche/' + encodeURIComponent(a.id) + '">' + logo(a) + "<span><b>Découvrir " + esc(a.nom) + "</b><small>Activité, secteur, opportunités et menaces</small></span><i>›</i></a>" +
        '<p class="note-legale">Résumé et note générés automatiquement par une IA à partir des titres de presse. Ce n\'est pas un conseil en investissement.</p>';
    });
  }

  /* ---------- chiffres clés : même bloc pour chaque entreprise ---------- */
  var chiffres = {};
  var COUL_CA = "#2f6bff", COUL_BN = "#00b894";
  function echelle(vals) { var m = Math.max.apply(null, vals.map(Math.abs)); return m >= 1e9 ? { d: 1e9, u: "Md" } : { d: 1e6, u: "M" }; }
  function symb(dev) { return { EUR: "€", USD: "$", GBP: "£", CHF: "CHF" }[dev] || dev || ""; }
  function montant(v, e, dev) { return v == null ? "—" : (v < 0 ? "−" : "") + nombre(Math.abs(v) / e.d, 1) + " " + e.u + symb(dev); }
  function pct(v) { return v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + nombre(Math.abs(v), 1) + " %"; }
  function barre_svg(x, y0, y1, w, cle) {
    var h = Math.abs(y1 - y0), r = Math.min(4, h), haut = y1 < y0;
    if (h < 0.5) return "";
    var d = haut
      ? "M" + x + " " + y0 + "V" + (y1 + r) + "Q" + x + " " + y1 + " " + (x + r) + " " + y1 + "H" + (x + w - r) + "Q" + (x + w) + " " + y1 + " " + (x + w) + " " + (y1 + r) + "V" + y0 + "Z"
      : "M" + x + " " + y0 + "V" + (y1 - r) + "Q" + x + " " + y1 + " " + (x + r) + " " + y1 + "H" + (x + w - r) + "Q" + (x + w) + " " + y1 + " " + (x + w) + " " + (y1 - r) + "V" + y0 + "Z";
    return '<path d="' + d + '" fill="' + cle + '"/>';
  }
  function blocChiffres(c) {
    var an = c.annees, dev = c.devise, der = an[an.length - 1], prec = an[an.length - 2];
    var e = echelle(an.map(function (a) { return a.ca; }));
    var croiss = prec && prec.ca ? (der.ca / prec.ca - 1) * 100 : null;
    var marge = der.benefice != null && der.ca ? der.benefice / der.ca * 100 : null;
    var tuile = function (t, v, s) { return '<div class="tuile"><span>' + t + "</span><b>" + v + "</b><small>" + s + "</small></div>"; };
    var tuiles = '<div class="tuiles">' +
      tuile("Croissance CA", pct(croiss), "en " + der.fin.slice(0, 4)) +
      tuile("Marge nette", pct(marge), "en " + der.fin.slice(0, 4)) +
      tuile("Trésorerie", montant(der.tresorerie, echelle([der.tresorerie || 0]), dev), "en " + der.fin.slice(0, 4)) + "</div>";
    // graphique : colonnes groupées, une seule échelle (même unité), zéro marqué
    var rond = function (v) { var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
    var W = 320, H = 170, g = 34, d = 8, b = 22, hautMax = rond(Math.max.apply(null, an.map(function (a) { return Math.max(a.ca, a.benefice || 0); })));
    var basMin = Math.min(0, Math.min.apply(null, an.map(function (a) { return a.benefice || 0; })));
    var y = function (v) { return d + (hautMax - v) / (hautMax - basMin) * (H - d - 22); };
    var pas = (W - g) / an.length, lignes = "", barres = "", cibles = "", etiq = "";
    [hautMax, hautMax / 2].forEach(function (v) {
      lignes += '<line x1="' + g + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" class="grille"/><text x="' + (g - 6) + '" y="' + (y(v) + 4) + '" class="axe" text-anchor="end">' + nombre(v / e.d, v / e.d < 10 && v / e.d % 1 ? 1 : 0) + "</text>";
    });
    lignes += '<line x1="' + g + '" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '" class="zero"/><text x="' + (g - 6) + '" y="' + (y(0) + 4) + '" class="axe" text-anchor="end">0</text>';
    an.forEach(function (a, i) {
      var cx = g + pas * i + pas / 2, xa = cx - b - 1, xb = cx + 1, annee = a.fin.slice(0, 4);
      barres += barre_svg(xa, y(0), y(a.ca), b, COUL_CA) + (a.benefice != null ? barre_svg(xb, y(0), y(a.benefice), b, COUL_BN) : "");
      etiq += '<text x="' + cx + '" y="' + (H - 4) + '" class="axe" text-anchor="middle">' + annee + "</text>";
      cibles += '<rect x="' + (cx - pas / 2) + '" y="0" width="' + pas + '" height="' + (H - 18) + '" fill="transparent" data-info="' + esc(annee + " · Chiffre d'affaires : " + montant(a.ca, e, dev) + " · Bénéfice net : " + montant(a.benefice, e, dev)) + '"/>';
    });
    var svg = '<svg class="graph" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Chiffre d\'affaires et bénéfice net sur ' + an.length + ' ans, en ' + e.u + symb(dev) + '">' + lignes + barres + etiq + cibles + "</svg>";
    var table = '<details class="tableau"><summary>Voir les chiffres</summary><table><thead><tr><th>Exercice</th><th>CA</th><th>Bénéfice net</th><th>Trésorerie</th><th>Dette</th></tr></thead><tbody>' +
      an.slice().reverse().map(function (a) { return "<tr><td>" + a.fin.slice(0, 4) + "</td><td>" + montant(a.ca, e, dev) + "</td><td>" + montant(a.benefice, e, dev) + "</td><td>" + montant(a.tresorerie, e, dev) + "</td><td>" + montant(a.dette, e, dev) + "</td></tr>"; }).join("") +
      "</tbody></table></details>";
    return '<div class="box sec chiffres"><h3>Chiffres clés</h3>' + tuiles +
      '<div class="legende"><span><i style="background:' + COUL_CA + '"></i>Chiffre d\'affaires</span><span><i style="background:' + COUL_BN + '"></i>Bénéfice net</span><em>en ' + e.u + symb(dev) + "</em></div>" +
      '<div class="graph-zone">' + svg + '<div class="bulle" hidden></div></div>' + table +
      '<p class="source">Exercices annuels publiés · source : Yahoo Finance</p></div>';
  }

  var fiches = {};
  function vFiche(id) {
    var a = parId[id];
    if (!a) return '<button class="back" data-retour>‹ Retour</button><div class="empty"><b>Entreprise introuvable</b></div>';
    var f = fiches[id] || (fiches[id] = json("data/fiches/" + encodeURIComponent(id) + ".json").catch(function () { return null; }));
    var ch = chiffres[id] || (chiffres[id] = json("data/chiffres/" + encodeURIComponent(id) + ".json").catch(function () { return null; }));
    return Promise.all([f, index.jours[0] ? brief(index.jours[0]) : null, ch]).then(function (r) {
      var fi = r[0], e = (r[1] && r[1].actions[id]) || {}, c = r[2];
      var tetePage = '<button class="back" data-retour>‹ Retour</button>' +
        '<div class="row dh">' + logo(a) + '<div class="nm"><div class="l1"><b>' + esc(a.nom) + "</b>" + (prix(e) ? '<span class="dh-px">' + ICO_COURS + esc(prix(e)) + "</span>" : "") + "</div>" +
        '<span class="seance">' + esc(a.code) + " · " + esc(a.place) + "</span></div></div>";
      if (!fi) return tetePage + '<div class="empty" style="padding-top:8vh"><div class="ec">📄</div><b>Fiche en préparation</b><span>La fiche de cette entreprise sera prête après la prochaine mise à jour.</span></div>';
      var liste = function (t) { return "<ul>" + t.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>"; };
      return tetePage +
        '<div class="fiche-tete"><span class="secteur">' + esc(fi.secteur) + '</span><p>' + esc(fi.resume) + "</p></div>" +
        (c && c.annees && c.annees.length ? blocChiffres(c) : "") +
        '<div class="box sec"><h3>Son activité</h3><p>' + esc(fi.activite) + "</p></div>" +
        '<div class="box sec"><h3>Ce qu\'elle vend</h3>' + liste(fi.offre) + "</div>" +
        '<div class="box sec"><h3>Comment elle crée de la valeur</h3><p>' + esc(fi.valeur) + "</p></div>" +
        '<div class="duo"><div class="box sec op"><h3>Opportunités</h3>' + liste(fi.opportunites) + '</div><div class="box sec me"><h3>Menaces</h3>' + liste(fi.menaces) + "</div></div>" +
        '<p class="note-legale">Fiche rédigée par une IA à partir de ses connaissances générales, mise à jour tous les trois mois (dernière : ' + dateJour(fi.genere_le) + "). Ce n'est pas un conseil en investissement.</p>";
    });
  }

  function vHistorique() {
    var entete = tete("Les jours précédents", "Historique");
    if (!mes.length) return entete + '<div class="empty" style="padding-top:10vh"><div class="ec">🕰️</div><b>Pas encore d\'historique</b><span>Choisis d\'abord les actions que tu suis.</span><a class="btn" href="#actions">Choisir mes actions</a></div>';
    var jours = index.jours.slice(0, 15);
    return Promise.all(jours.map(brief)).then(function (liste) {
      var html = "";
      liste.forEach(function (b) {
        if (!b) return;
        if (b.jour === index.jours[0]) return; // le brief du jour est dans « Ma bourse du jour »
        var avec = mes.filter(function (id) { return parId[id] && b.actions[id] && b.actions[id].actu; });
        if (!avec.length) return;
        html += '<div class="jour">' + cap(dateJour(b.jour)) + '</div><div class="box hist">' + avec.map(function (id) {
          var a = parId[id], x = b.actions[id].actu;
          return '<a class="hl" href="#actu/' + encodeURIComponent(id) + "/" + b.jour + '">' + logo(a) + '<div class="tx"><b>' + esc(a.nom) + "</b> · " + esc(x.resume) + '</div><span class="pill ' + sens(x.note) + '">' + noteTxt(x.note) + "</span></a>";
        }).join("") + "</div>";
      });
      return entete + (html || '<div class="empty" style="padding-top:10vh"><div class="ec">🕰️</div><b>Rien pour l\'instant</b><span>Les jours où tes actions font l\'actualité apparaîtront ici.</span></div>');
    });
  }

  function vActions() {
    return tete("Bibliothèque", "Mes actions") +
      '<input class="srch" id="srch" type="search" placeholder="Rechercher : nom ou code…" autocomplete="off" aria-label="Rechercher une action">' +
      '<p class="astuce">Touche une entreprise pour découvrir sa fiche.</p>' +
      '<div id="listes">' + listes("") + "</div>";
  }

  function listes(q) {
    q = q.trim().toLowerCase();
    var ok = function (a) { return !q || (a.nom + " " + a.code + " " + a.id).toLowerCase().indexOf(q) >= 0; };
    var suivies = mes.map(function (id) { return parId[id]; }).filter(function (a) { return a && ok(a); });
    var autres = catalogue.filter(function (a) { return mes.indexOf(a.id) < 0 && ok(a); });
    var ligne = function (a, on) {
      return '<div class="li"><a class="li-lien" href="#fiche/' + encodeURIComponent(a.id) + '">' + logo(a) + '<div class="tx"><b>' + esc(a.nom) + "</b><span>" + esc(a.code) + " · " + esc(a.place) + '</span></div><span class="chev" aria-hidden="true">›</span></a>' +
        '<button class="tog' + (on ? " on" : "") + '" data-tog="' + esc(a.id) + '" aria-pressed="' + on + '" aria-label="' + (on ? "Ne plus suivre " : "Suivre ") + esc(a.nom) + '">' + (on ? "✓" : "+") + "</button></div>";
    };
    return '<div class="s">Suivies (' + mes.length + ")</div>" +
      '<div class="box grp">' + (suivies.length ? suivies.map(function (a) { return ligne(a, true); }).join("") : '<div class="vide-grp">' + (q ? "Aucune action suivie ne correspond." : "Aucune pour l'instant : ajoute-en depuis la bibliothèque.") + "</div>") + "</div>" +
      '<div class="s">Bibliothèque</div>' +
      '<div class="box grp">' + (autres.length ? autres.map(function (a) { return ligne(a, false); }).join("") : '<div class="vide-grp">' + (q ? "Aucune entreprise ne correspond." : "Tu suis déjà toute la bibliothèque.") + "</div>") + "</div>";
  }


  /* ---------- onboarding : première visite sur cet appareil ---------- */
  var CLE_BIENVENUE = "lincoln.bienvenue";
  var ETAPES = [
    { visuel: '<img class="ob-logo" src="icon.svg" alt="" width="96" height="96">',
      titre: "Bienvenue sur Lincoln",
      texte: "Chaque matin, l'essentiel de l'actualité de tes actions, résumé en une phrase. 30 secondes, pas plus." },
    { visuel: '<div class="ob-note"><span class="ob-n">72</span><span class="ob-sur">/100</span><div class="jauge pos"><i class="rempli" style="left:50%;width:22%"></i><i class="milieu"></i><i class="curseur" style="left:72%"></i></div><div class="scale"><span>0</span><span>50</span><span>100</span></div></div>',
      titre: "Une note sur 100",
      texte: "Chaque nouvelle reçoit une note : 50 veut dire neutre, plus on s'approche de 100, meilleure elle est pour le cours, plus on s'approche de 0, plus elle est mauvaise." },
    { visuel: '<div class="ob-ec">☕</div>',
      titre: "Pas de nouvelle, pas de bruit",
      texte: "Si rien ne se passe sur tes actions, rien ne s'affiche. Ta liste reste sur cet appareil : pas de compte, pas d'e-mail." }
  ];
  function bienvenue() {
    try { if (localStorage.getItem(CLE_BIENVENUE) || mes.length) return; } catch (e) { return; }
    var i = 0, ov = document.createElement("div");
    ov.className = "ob"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Bienvenue sur Lincoln");
    function fin(versActions) {
      try { localStorage.setItem(CLE_BIENVENUE, "1"); } catch (e) {}
      ov.remove(); document.body.classList.remove("ob-ouvert");
      if (versActions) location.hash = "#actions";
    }
    function afficher() {
      var et = ETAPES[i], dernier = i === ETAPES.length - 1;
      ov.innerHTML = '<div class="ob-boite">' +
        (dernier ? "" : '<button class="ob-passer" data-ob="passer">Passer</button>') +
        '<div class="ob-visuel">' + et.visuel + "</div><h2>" + et.titre + "</h2><p>" + et.texte + "</p>" +
        '<div class="ob-points">' + ETAPES.map(function (_, k) { return '<i class="' + (k === i ? "on" : "") + '"></i>'; }).join("") + "</div>" +
        '<button class="btn ob-suivant" data-ob="' + (dernier ? "fin" : "suivant") + '">' + (dernier ? "Choisir mes actions" : "Suivant") + "</button></div>";
    }
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-ob]"); if (!b) return;
      if (b.dataset.ob === "suivant") { i++; afficher(); }
      else fin(true);
    });
    afficher();
    document.body.appendChild(ov); document.body.classList.add("ob-ouvert");
  }

  /* ---------- routage ---------- */
  var precedent = "#aujourdhui";
  function rendre() {
    var h = location.hash || "#aujourdhui", m, contenu, onglet;
    if ((m = h.match(/^#actu\/([^/]+)\/(\d{4}-\d{2}-\d{2})$/))) { contenu = vDetail(decodeURIComponent(m[1]), m[2]); onglet = precedent.slice(1).split("/")[0]; }
    else if ((m = h.match(/^#fiche\/(.+)$/))) { contenu = vFiche(decodeURIComponent(m[1])); onglet = "actions"; }
    else if (h === "#historique") { contenu = vHistorique(); onglet = "historique"; }
    else if (h === "#actions") { contenu = vActions(); onglet = "actions"; }
    else { contenu = vAujourdhui(); onglet = "aujourdhui"; }
    if (h.indexOf("#actu/") !== 0 && h.indexOf("#fiche/") !== 0) precedent = h;
    document.querySelectorAll(".tabbar a").forEach(function (a) { if (a.dataset.tab === onglet) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    Promise.resolve(contenu).then(function (html) { vue.innerHTML = html; window.scrollTo(0, 0); });
  }

  vue.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-tog]");
    if (t) {
      var id = t.dataset.tog, i = mes.indexOf(id);
      if (i >= 0) mes.splice(i, 1); else mes.push(id);
      ecrireMes();
      var srch = document.getElementById("srch");
      document.getElementById("listes").innerHTML = listes(srch ? srch.value : "");
      return;
    }
    if (ev.target.closest("[data-retour]")) { if (history.length > 1) history.back(); else location.hash = "#aujourdhui"; }
  });
  function bulle(ev) {
    var t = ev.target.closest && ev.target.closest("[data-info]"), zone = ev.target.closest && ev.target.closest(".graph-zone");
    document.querySelectorAll(".graph-zone .bulle").forEach(function (bl) { if (!zone || !zone.contains(bl)) bl.hidden = true; });
    if (!t || !zone) return;
    var bl = zone.querySelector(".bulle"), r = t.getBoundingClientRect(), z = zone.getBoundingClientRect();
    bl.innerHTML = t.dataset.info.split(" · ").map(function (l, i) { return i ? "<span>" + l + "</span>" : "<b>" + l + "</b>"; }).join("");
    bl.hidden = false;
    var x = r.left - z.left + r.width / 2;
    bl.style.left = Math.max(70, Math.min(z.width - 70, x)) + "px";
  }
  vue.addEventListener("click", bulle);
  vue.addEventListener("mouseover", function (ev) { if (ev.target.closest && ev.target.closest(".graph-zone")) bulle(ev); });
  vue.addEventListener("input", function (ev) { if (ev.target.id === "srch") document.getElementById("listes").innerHTML = listes(ev.target.value); });
  window.addEventListener("hashchange", rendre);

  vue.innerHTML = '<div class="charge">Chargement…</div>';
  Promise.all([json("data/catalogue.json"), json("data/index.json").catch(function () { return { jours: [] }; })]).then(function (r) {
    catalogue = r[0]; index = r[1];
    catalogue.forEach(function (a) { parId[a.id] = a; });
    mes = mes.filter(function (id) { return parId[id]; });
    rendre();
    bienvenue();
  }).catch(function () { vue.innerHTML = '<div class="empty"><div class="ec">⚠️</div><b>Connexion impossible</b><span>Vérifie ta connexion et recharge la page.</span></div>'; });

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(function () {});
})();
