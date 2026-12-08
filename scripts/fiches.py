"""Fiches entreprise de Lincoln.

Pour chaque entreprise du catalogue (data/catalogue.json), écrit data/fiches/<id>.json :
secteur, activité, offre, création de valeur, opportunités et menaces, en quelques lignes.
Une fiche n'est (re)générée que si elle manque ou a plus de 90 jours.
Usage : python scripts/fiches.py [--tout]   (--tout : régénère toutes les fiches)
"""
import json
import sys
from datetime import date, timedelta
from pathlib import Path

from brief import DATA, MODELE

FICHES = DATA / "fiches"
VALIDITE = timedelta(days=90)

SYSTEME = """Tu rédiges les fiches entreprise de Lincoln, une appli qui explique la bourse simplement.
Pour l'entreprise cotée donnée, écris en français une fiche synthétique mais précise, pour un particulier qui veut comprendre
ce que fait l'entreprise avant d'en suivre l'action :
- secteur : le secteur d'activité, en quelques mots (ex. « Luxe », « Semi-conducteurs », « Télécommunications »).
- resume : une phrase qui dit ce que fait l'entreprise.
- activite : 2 ou 3 phrases sur ses métiers, ses marchés et sa place dans son secteur.
- offre : 3 à 5 éléments courts : ce qu'elle vend (produits, services, marques phares).
- valeur : 2 phrases sur la façon dont elle crée de la valeur et gagne de l'argent (modèle économique, clients, atouts).
- opportunites : 3 opportunités, une courte phrase chacune.
- menaces : 3 menaces ou risques, une courte phrase chacune.
Sois concret et factuel. Ne donne pas de chiffres précis (chiffre d'affaires, cours, effectifs) : ils changent vite.
Ce n'est pas un conseil en investissement."""

SCHEMA = {
    "type": "object",
    "properties": {
        "secteur": {"type": "string"},
        "resume": {"type": "string"},
        "activite": {"type": "string"},
        "offre": {"type": "array", "items": {"type": "string"}},
        "valeur": {"type": "string"},
        "opportunites": {"type": "array", "items": {"type": "string"}},
        "menaces": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["secteur", "resume", "activite", "offre", "valeur", "opportunites", "menaces"],
    "additionalProperties": False,
}


def a_jour(chemin):
    try:
        fiche = json.loads(chemin.read_text(encoding="utf-8"))
        return date.today() - date.fromisoformat(fiche["genere_le"]) < VALIDITE
    except (OSError, ValueError, KeyError):
        return False


def generer(client, action):
    reponse = client.messages.create(
        model=MODELE,
        max_tokens=4000,
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        system=SYSTEME,
        messages=[{"role": "user", "content": f"Entreprise : {action['nom']} (code {action['id']}, cotée sur {action['place']})"}],
    )
    if reponse.stop_reason == "refusal":
        return None
    fiche = json.loads(next(b.text for b in reponse.content if b.type == "text"))
    fiche["offre"] = fiche["offre"][:5]
    fiche["opportunites"] = fiche["opportunites"][:3]
    fiche["menaces"] = fiche["menaces"][:3]
    fiche["genere_le"] = date.today().isoformat()
    return fiche


def main():
    import anthropic
    tout = "--tout" in sys.argv
    catalogue = json.loads((DATA / "catalogue.json").read_text(encoding="utf-8"))
    FICHES.mkdir(exist_ok=True)
    client = anthropic.Anthropic()
    faites = []
    for action in catalogue:
        chemin = FICHES / f"{action['id']}.json"
        if not tout and a_jour(chemin):
            continue
        try:
            fiche = generer(client, action)
        except Exception as e:  # une fiche ratée n'empêche pas les autres
            print(f"  {action['id']} : fiche impossible ({e})", file=sys.stderr)
            continue
        if fiche:
            chemin.write_text(json.dumps(fiche, ensure_ascii=False, indent=1), encoding="utf-8")
            faites.append(action["id"])
    print(f"Fiches générées : {', '.join(faites) or 'aucune (toutes à jour)'}")


if __name__ == "__main__":
    main()
