"""Brief quotidien de Lincoln.

Pour chaque action du catalogue (data/catalogue.json) :
1. récupère les titres d'actualité des 16 dernières heures (Google Actualités, flux RSS) ;
2. récupère le cours et sa variation (Yahoo Finance) ;
3. s'il y a des titres, demande à Claude s'il y a une vraie nouvelle sur l'entreprise,
   un résumé très court et une note sur 100 (0 = très mauvaise nouvelle pour le cours, 50 = neutre, 100 = excellente).

Écrit data/jours/AAAA-MM-JJ.json et met à jour data/index.json.
Usage : python scripts/brief.py [--sans-ia] [--planifie]
  --sans-ia  : teste la collecte sans appeler Claude
  --planifie : lancement automatique du matin ; ne fait le brief qu'une fois par jour, à partir de 6 h 45 (Paris)
"""
import email.utils
import json
import os
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

RACINE = Path(__file__).resolve().parent.parent
DATA = RACINE / "data"
PARIS = ZoneInfo("Europe/Paris")
MODELE = os.environ.get("LINCOLN_MODELE", "claude-haiku-5-5")
UA = "Mozilla/5.0 (compatible; LincolnBrief/1.0)"
MAX_TITRES = 15
JOURS_GARDES = 60
FENETRE_H = 16          # une nouvelle de plus de 16 h n'est pas prise
HEURE_BRIEF = (6, 45)   # le brief automatique ne part pas avant 6 h 45 à Paris (cron à 7 h 00 été comme hiver)

# Libellé d'une note sur 100 : (borne haute incluse, libellé)
LIBELLES = [(19, "Très négatif"), (39, "Négatif"), (46, "Plutôt négatif"), (53, "Neutre"),
            (60, "Plutôt positif"), (80, "Positif"), (100, "Très positif")]


def libelle(note):
    return next(l for borne, l in LIBELLES if note <= borne)


def lire_url(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


# éditions de Google Actualités : « en » pour les sociétés surtout couvertes par la presse anglophone
LANGUES = {"fr": {"hl": "fr", "gl": "FR", "ceid": "FR:fr"}, "en": {"hl": "en-US", "gl": "US", "ceid": "US:en"}}


def titres_24h(action, debut):
    """Titres publiés depuis `debut`, sans doublons, les plus récents d'abord."""
    # « requete » : recherche sur mesure pour les noms ambigus (Visa, Orange…), sinon le nom exact entre guillemets
    q = (action.get("requete") or f'"{action["recherche"]}"') + " when:1d"
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode(
        {"q": q, **LANGUES.get(action.get("langue", "fr"), LANGUES["fr"])})
    racine = ET.fromstring(lire_url(url))
    vus, titres = set(), []
    for item in racine.iter("item"):
        titre = (item.findtext("title") or "").strip()
        source = (item.findtext("source") or "").strip()
        if source and titre.endswith(" - " + source):
            titre = titre[: -len(" - " + source)]
        try:
            date = email.utils.parsedate_to_datetime(item.findtext("pubDate"))
        except (TypeError, ValueError):
            continue
        cle = titre.lower()[:80]
        if date < debut or not titre or cle in vus:
            continue
        vus.add(cle)
        titres.append({"titre": titre, "source": source, "url": item.findtext("link") or "",
                       "date": date.astimezone(timezone.utc).isoformat(timespec="minutes")})
    titres.sort(key=lambda t: t["date"], reverse=True)
    return titres[:MAX_TITRES]


def cours(action):
    """Dernier cours de clôture (ou en séance) et variation par rapport à la séance précédente."""
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(action['id'])}?range=5d&interval=1d"
    res = json.loads(lire_url(url))["chart"]["result"][0]
    clotures = [c for c in res["indicators"]["quote"][0]["close"] if c is not None]
    prix = res["meta"].get("regularMarketPrice") or clotures[-1]
    precedent = clotures[-2] if len(clotures) >= 2 else res["meta"].get("chartPreviousClose")
    variation = (prix / precedent - 1) * 100 if precedent else None
    # date de la séance du cours, dans le fuseau de la place de cotation
    seance = None
    if res["meta"].get("regularMarketTime"):
        fuseau = ZoneInfo(res["meta"].get("exchangeTimezoneName") or "Europe/Paris")
        seance = datetime.fromtimestamp(res["meta"]["regularMarketTime"], fuseau).date().isoformat()
    return {"prix": round(prix, 2), "devise": res["meta"].get("currency", ""),
            "variation": round(variation, 2) if variation is not None else None, "seance": seance}


SYSTEME = """Tu es l'analyste de Lincoln, une appli qui donne chaque matin une actualité boursière ultra-synthétique.
On te donne les titres de presse des 16 dernières heures qui mentionnent une entreprise cotée.

1. Décide s'il y a une VRAIE nouvelle sur l'entreprise : résultats, chiffre d'affaires, prévisions, contrat, acquisition ou cession,
   produit, enquête ou décision réglementaire, procès, dirigeants, dividende ou rachat d'actions, changement de recommandation
   d'analyste, ou un événement de son secteur qui la touche directement.
   Ne comptent PAS : les simples commentaires de cours (« le titre recule de 1 % »), les points de marché généraux, les palmarès,
   les articles sans lien réel avec l'entreprise, les publicités. S'il n'y a que ça, réponds actualite = false.
2. Si actualite = true :
   - resume : UNE phrase en français, factuelle et complète, de 110 caractères maximum (espaces compris) :
     elle doit tenir en entier sur trois lignes de téléphone. Va à l'essentiel, sans le nom de l'entreprise au début.
   - points : 1 à 3 points clés très courts (chiffres si disponibles).
   - note : entier de 0 à 100 qui dit à quel point la nouvelle est bonne pour le cours de l'action.
     50 = neutre ; plus on s'approche de 100, plus elle est positive ; plus on s'approche de 0, plus elle est négative.
     Repères : 40-60 = effet faible ; 25-40 ou 60-75 = effet net ; moins de 25 ou plus de 75 = nouvelle majeure
     (avertissement sur résultats, OPA, scandale, résultats très au-delà des attentes). Sois mesuré : la plupart des nouvelles sont entre 35 et 65.
     Juge la nouvelle elle-même (ce qu'elle change pour l'entreprise), pas le mouvement du cours.
   - pourquoi : une ou deux phrases qui justifient la note.
   - sources : numéros (de 1 à N) des titres que tu as utilisés, 3 maximum.
3. Une même nouvelle n'est publiée qu'UNE fois. On te donne les nouvelles déjà publiées par Lincoln ces 7 derniers jours
   pour cette entreprise. Si les titres du jour ne font que reprendre, commenter, analyser ou détailler un événement déjà
   publié (même par d'autres médias, même avec de nouveaux chiffres ou avis), réponds actualite = false.
   Seule une étape nouvelle et concrète compte comme une nouvelle actualité (par exemple : les résultats publiés après avoir été
   annoncés, un accord signé après des négociations, une décision officielle après une rumeur) ; présente-la alors comme la suite.
   Si les titres mélangent un événement déjà publié et un événement nouveau, ne parle que du nouveau.
N'invente rien qui ne soit pas dans les titres. Ceci n'est pas un conseil en investissement."""

SCHEMA = {
    "type": "object",
    "properties": {
        "actualite": {"type": "boolean"},
        "resume": {"type": "string"},
        "points": {"type": "array", "items": {"type": "string"}},
        "note": {"type": "integer"},
        "pourquoi": {"type": "string"},
        "sources": {"type": "array", "items": {"type": "integer"}},
    },
    "required": ["actualite", "resume", "points", "note", "pourquoi", "sources"],
    "additionalProperties": False,
}


RESUME_MAX = 125  # au-delà, le résumé dépasse trois lignes sur un téléphone


def raccourcir(client, phrase):
    """Demande une version plus courte du résumé (3 essais max) et garde la plus courte, sans jamais la couper."""
    meilleure = phrase
    for _ in range(3):
        reponse = client.messages.create(
            model=MODELE, max_tokens=1000, output_config={"effort": "low"},
            messages=[{"role": "user", "content": f"Cette phrase fait {len(meilleure)} caractères. Réécris-la en français en 100 caractères "
                       "maximum, espaces compris : garde seulement le fait principal, supprime les détails secondaires. "
                       "Réponds uniquement par la nouvelle phrase.\n\n" + meilleure}])
        texte = next((b.text for b in reponse.content if b.type == "text"), "").strip().strip('"«» ')
        if texte and len(texte) < len(meilleure):
            meilleure = texte
        if len(meilleure) <= RESUME_MAX:
            break
    return meilleure


def analyser(client, action, titres, deja=()):
    lignes = "\n".join(f"{i}. [{t['source']}] {t['titre']}" for i, t in enumerate(titres, 1))
    memoire = "\n".join(f"- {jour} : {resume}" for jour, resume in deja) or "- aucune"
    reponse = client.messages.create(
        model=MODELE,
        max_tokens=4000,
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
        system=SYSTEME,
        messages=[{"role": "user", "content": f"Entreprise : {action['nom']} ({action['id']})\n\n"
                   f"Nouvelles déjà publiées par Lincoln ces 7 derniers jours :\n{memoire}\n\n"
                   f"Titres des 16 dernières heures :\n{lignes}"}],
    )
    if reponse.stop_reason == "refusal":
        return None
    texte = next(b.text for b in reponse.content if b.type == "text")
    r = json.loads(texte)
    if not r["actualite"]:
        return None
    resume = r["resume"].strip()
    if len(resume) > RESUME_MAX:
        resume = raccourcir(client, resume)
    note = max(0, min(100, int(r["note"])))
    sources = [titres[i - 1] for i in r["sources"] if 1 <= i <= len(titres)][:3] or titres[:1]
    return {"resume": resume, "points": [p.strip() for p in r["points"]][:3], "note": note,
            "libelle": libelle(note), "pourquoi": r["pourquoi"].strip(),
            "sources": [{k: s[k] for k in ("titre", "source", "url", "date")} for s in sources],
            # date de la nouvelle = la plus récente des sources retenues
            "date": max(s["date"] for s in sources)}


def traiter(client, action, debut, deja=()):
    entree = {"id": action["id"]}
    try:
        entree.update(cours(action))
    except Exception as e:  # le cours est un bonus : on continue sans
        print(f"  {action['id']} : cours indisponible ({e})", file=sys.stderr)
    try:
        titres = titres_24h(action, debut)
    except Exception as e:
        print(f"  {action['id']} : actualités indisponibles ({e})", file=sys.stderr)
        return entree
    entree["nb_titres"] = len(titres)
    if titres and client:
        try:
            actu = analyser(client, action, titres, deja)
            if actu:
                entree["actu"] = actu
        except Exception as e:
            print(f"  {action['id']} : analyse impossible ({e})", file=sys.stderr)
    elif titres:
        entree["titres"] = titres[:3]  # mode --sans-ia : on garde un aperçu brut
    return entree


def main():
    sans_ia = "--sans-ia" in sys.argv
    planifie = "--planifie" in sys.argv
    maintenant = datetime.now(timezone.utc)
    debut = maintenant - timedelta(hours=FENETRE_H)
    local = maintenant.astimezone(PARIS)
    jour = local.date().isoformat()
    fichier = DATA / "jours" / f"{jour}.json"
    if planifie:
        # le cron tourne à 5 h et 6 h UTC : on ne garde que celui qui tombe à 7 h à Paris
        if (local.hour, local.minute) < HEURE_BRIEF:
            print(f"{local:%H:%M} à Paris : trop tôt, le brief du matin part à 7 h.")
            return
        if fichier.exists() and json.loads(fichier.read_text(encoding="utf-8")).get("planifie"):
            print(f"Le brief du {jour} a déjà été fait ce matin.")
            return
    catalogue = json.loads((DATA / "catalogue.json").read_text(encoding="utf-8"))

    client = None
    if not sans_ia:
        import anthropic
        client = anthropic.Anthropic()

    # mémoire : nouvelles publiées les 7 jours précédents, pour ne jamais republier le même événement
    deja = {}
    for f in sorted((DATA / "jours").glob("*.json"))[-8:]:
        if f.stem >= jour:
            continue
        for ident, e in json.loads(f.read_text(encoding="utf-8")).get("actions", {}).items():
            if e.get("actu"):
                deja.setdefault(ident, []).append((f.stem, e["actu"]["resume"]))

    with ThreadPoolExecutor(max_workers=4) as pool:
        entrees = list(pool.map(lambda a: traiter(client, a, debut, deja.get(a["id"], ())), catalogue))

    brief = {
        "jour": jour,
        "genere_le": maintenant.isoformat(timespec="minutes"),
        "planifie": planifie,
        "fenetre": {"debut": debut.isoformat(timespec="minutes"), "fin": maintenant.isoformat(timespec="minutes")},
        "actions": {e.pop("id"): e for e in entrees},
    }
    (DATA / "jours").mkdir(exist_ok=True)
    fichier.write_text(json.dumps(brief, ensure_ascii=False, indent=1), encoding="utf-8")

    fichiers = sorted((DATA / "jours").glob("*.json"), reverse=True)
    for vieux in fichiers[JOURS_GARDES:]:
        vieux.unlink()
    jours = [f.stem for f in fichiers[:JOURS_GARDES]]
    (DATA / "index.json").write_text(json.dumps({"jours": jours, "maj": brief["genere_le"]}, ensure_ascii=False, indent=1), encoding="utf-8")

    avec = [i for i, e in brief["actions"].items() if "actu" in e]
    print(f"{jour} : {len(avec)} action(s) avec une nouvelle sur {len(catalogue)} : {', '.join(avec) or 'aucune'}")


if __name__ == "__main__":
    main()
