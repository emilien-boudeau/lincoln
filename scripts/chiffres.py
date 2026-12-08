"""Chiffres clés de Lincoln (sans IA).

Pour chaque entreprise du catalogue, écrit data/chiffres/<id>.json avec les 4 derniers exercices annuels :
chiffre d'affaires, résultat opérationnel, bénéfice net, flux de trésorerie disponible et dette totale (source : Yahoo Finance).
Un fichier n'est rafraîchi que s'il a plus de 7 jours.
Usage : python scripts/chiffres.py [--tout]
"""
import json
import sys
import time
import urllib.parse
from datetime import date, timedelta

from brief import DATA, lire_url

CHIFFRES = DATA / "chiffres"
VALIDITE = timedelta(days=7)
TYPES = {"annualOperatingRevenue": "ca", "annualOperatingIncome": "resultat_op", "annualNetIncome": "benefice",
         "annualFreeCashFlow": "tresorerie", "annualTotalDebt": "dette"}


def a_jour(chemin):
    try:
        return date.today() - date.fromisoformat(json.loads(chemin.read_text(encoding="utf-8"))["maj"]) < VALIDITE
    except (OSError, ValueError, KeyError):
        return False


def recuperer(action):
    url = (f"https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{urllib.parse.quote(action['id'])}?"
           + urllib.parse.urlencode({"type": ",".join(TYPES), "period1": 1420070400, "period2": int(time.time())}))
    resultats = json.loads(lire_url(url))["timeseries"]["result"]
    annees, devise = {}, None
    for r in resultats:
        typ = r["meta"]["type"][0]
        for v in r.get(typ) or []:
            if not v:
                continue
            annee = annees.setdefault(v["asOfDate"], {"fin": v["asOfDate"]})
            annee[TYPES[typ]] = v["reportedValue"]["raw"]
            devise = devise or v.get("currencyCode")
    lignes = [a for _, a in sorted(annees.items()) if "ca" in a][-4:]
    return {"devise": devise, "annees": lignes, "maj": date.today().isoformat()} if lignes else None


def main():
    tout = "--tout" in sys.argv
    catalogue = json.loads((DATA / "catalogue.json").read_text(encoding="utf-8"))
    CHIFFRES.mkdir(exist_ok=True)
    faits = []
    for action in catalogue:
        chemin = CHIFFRES / f"{action['id']}.json"
        if not tout and a_jour(chemin):
            continue
        try:
            donnees = recuperer(action)
        except Exception as e:  # un échec n'empêche pas les autres
            print(f"  {action['id']} : chiffres indisponibles ({e})", file=sys.stderr)
            continue
        if donnees:
            chemin.write_text(json.dumps(donnees, ensure_ascii=False, indent=1), encoding="utf-8")
            faits.append(action["id"])
    print(f"Chiffres mis à jour : {', '.join(faits) or 'aucun (tous à jour)'}")


if __name__ == "__main__":
    main()
