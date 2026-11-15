# Règles v0

Ce dossier contient les règles qui produisent la phrase du widget : le créneau de sortie, la tenue, la nuit et les achats à prévoir. Elles sont écrites en JSON pour que les apps iOS et Android les lisent telles quelles.

## Charte : des repères officiels, pas d'avis médical

1. L'app ne donne aucun avis médical. Elle ne traite ni la fièvre, ni les symptômes, ni les médicaments, et ne promet aucune sécurité.
2. Toute phrase qui touche à la santé ou à la sécurité relaie une source officielle. Elle est citée entre guillemets ou fidèlement résumée, avec le nom de l'organisme et un lien. Sont admises les autorités publiques françaises (niveau `A`) et, à défaut, une autorité publique étrangère nommée comme telle (`A-etranger`).
3. Les tenues, l'heure de sortie et les achats à prévoir sont des suggestions pratiques, présentées comme telles. Elles ne contredisent jamais un relais officiel.
4. Les indications des fabricants (TOG, norme NF EN 16781) sont présentées comme telles. L'étiquette du produit fait foi.
5. Aucun produit contraire aux repères officiels n'est proposé : tour de lit, couverture, couette, oreiller, cale-bébé, réducteur de lit, crème solaire avant 1 an.
6. Un message qui cite une source marquée `a_verifier` ne peut pas être publié.
7. `npm test` contrôle les points 2 et 4 avant de lancer les tests : un message officiel sans source publique fait échouer la commande.

## Fichiers

| Fichier | Rôle |
|---|---|
| `v0/rules.json` | Seuils, tables et déclencheurs |
| `v0/messages.fr.json` | Textes, avec leur type (`officiel`, `pratique`, `fabricant`, `meteo`) et leurs sources |
| `v0/sources.json` | Registre des sources : organisme, lien, niveau, statut de vérification |
| `v0/test-vectors.json` | Cas de test : une journée en entrée, la sortie attendue |
| `../engine/engine.js` | Moteur partagé par l'app web, le widget iPhone et les tests (sans dépendance) |

## Lancer les tests

```sh
npm test
node tools/run-vectors.js --show creneau-fortes-chaleurs   # résultat complet d'un cas, en JSON
```

## Entrée du moteur

| Champ | Contenu |
|---|---|
| `date`, `now` | Jour (`AAAA-MM-JJ`) et heure locale (`HH:MM`) |
| `profile` | Un enfant : `birth` (`AAAA-MM-JJ`, ou `AAAA-MM` : le moteur compte alors le 15 du mois), `transport` (`poussette`, `porte_bebe`, `a_pied` à partir de 2 ans, `voiture`), `outing_window`, `outing_duration_h`, `outfit_offset` (de -2 à +2, réglage « Tendance »), `room_temp_c` (sa chambre, pour la nuit), `day_room_temp_c` (la pièce où il passe la journée, pour la tenue à la maison), `day_style` (`sans_pyjama` ou rien), `night_options` (tenue de nuit choisie par tranche : `{ n20: 'tog-1' }`), `inventory` (`{ catégorie: [tailles] }`, une taille par pièce possédée : `['6m', '6m', '6m']`, trois en 6 mois), `wash_days` (jours entre deux lessives, commun au foyer ; sinon `purchases.quantities.wash_days_default`). Plusieurs enfants : un appel par enfant |
| `forecast` | `daylight` (`sunrise`, `sunset`), `hourly` (`time`, `temp_c`, `feels_c`, `precip_prob`, `precip_mm`, `gust_kmh`, `uv`, et pour l'air, facultatifs : `aqi`, indice européen, `o3`, `no2`, `pm10` en µg/m³), `daily.tmax_c` facultatif |
| `alerts` | `vigilance` (`[{ phenomenon, color }]`, couleurs Météo-France), `air` (`{ episode, pollutant }`, un épisode déclaré ; pas encore branché) |
| `outlook` | Semaines à venir : `week_start`, `tmax_mean`, `tmean`, `rainy_days`, `uv_max_mean` |

Le profil ne quitte jamais le téléphone.

## Qualité de l'air (`air`)

L'app demande à Open-Meteo la prévision horaire du modèle européen CAMS (Copernicus) : l'indice européen (`european_aqi`) et l'ozone, le dioxyde d'azote et les PM10. Le moteur (`airEpisode`) retient un épisode signalé (`alerts.air`), sinon un polluant prévu au-dessus de son seuil d'information et de recommandation (`air.information_thresholds`, Code de l'environnement, art. R221-1) : ozone ou dioxyde d'azote en moyenne horaire, PM10 en moyenne de la journée (au moins `min_hours` heures prévues). L'ozone passe d'abord : il écarte l'après-midi (`outing.ozone_episode_blocked_hours`). Les relais Santé.fr commencent alors par la valeur prévue et le seuil (`air.intro.prevision.*`), « prévision Copernicus, pas un épisode déclaré ». L'indice s'affiche dans le ciel (`air.index.bands`, libellés `labels.air_levels`), sans message de santé. Sans réponse d'air, rien ne change.

## Âges et modes de sortie

- `outfit.age_variants` : tenues propres aux enfants de 2 ans et plus (haut et pantalon plutôt que body et pyjama, manteau plutôt que combinaison, pas de chancelière), tranche par tranche.
- `outfit.transport` : chaque mode décale la tranche (`band_shift`), remplace ou retire des vêtements et choisit la protection contre la pluie (`rain_gear`). `a_pied` n'existe qu'à partir de `min_age_m` ; plus jeune, l'enfant est habillé comme en poussette. En voiture chauffée ou climatisée (`voiture.cabin`, `profile.car_climate`, oui sans réglage) : dans le siège, la tenue de la maison pour un habitacle à `temp_c` (ou celle du dehors si elle est plus légère ; après 2 ans, le pantalon du dehors reste), la couverture par-dessus le harnais au départ quand la tranche le demande (`cover_bands`), et le reste de la tenue du dehors dans le sac pour la sortie de la voiture (`journee.car` : siège, couverture, et heure par heure ce qu'on lui met en sortant) ; sans chauffage ni clim (`car_climate: false`), la tenue du dehors, combinaison et manteau devenus une couverture par-dessus le harnais. `poussette_chanceliere` : la poussette quand une chancelière est notée dans la garde-robe (`inventory.chanceliere`, ou `stroller_muff` reçu par les widgets), avant `max_age_m` : la chancelière remplace la combinaison, sans chaussons, et la combinaison va dans le sac (`carry_reason`) ; `base` : le mode choisi par le parent, pour l'affichage et les achats.
- Soleil (indice UV `relay_triggers.uv_at_least` pendant la sortie) : un mode avec `sun_gear` (la poussette) met le pare-soleil ou l'ombrelle dans le sac, quelle que soit la température, et ajoute `relay.sun.shade` (Santé publique France, sauf si les fortes chaleurs l'ont déjà dit) et `relay.sun.stroller_no_cover` (jamais de linge sur la poussette ; Luxembourg et INSPQ, faute de source française). En porte-bébé, `relay.sun.shade`, et le chapeau dans le sac dès `sun_hat_feels_c_at_least` °C ressentis (`journee.bag.sun_feels_c_at_least` dans les autres modes), avec `sun_note` (chapeau à larges bords ou à bavolet, suggestion pratique) aux mêmes heures.
- Pluie : l'habillage pluie du mode (poussette) ou le parapluie (porte-bébé : une cape ou une housse recouvrirait le bébé, ce que Santé Canada déconseille) entre dans le sac, et le conseil « Pluie possible » s'affiche, dès `outfit.overlays.rain_cover_prob_at_least` (20 %, le seuil où l'app dit « averse possible » et où le créneau perd des points) ; en porte-bébé, à `safety.rain_prob_at_least` (50 %, pluie probable), `safety.rain_relay` le déconseille sans parapluie (suggestion pratique, sans source officielle), avec le repère officiel `safety.cover_relay` (rien ne recouvre le bébé) ; sous le créneau idéal, le seuil de 60 % écarte l'heure.
- `outfit.transport.porte_bebe.safety` : repères de sécurité du portage, officiels et cités, en tête des conseils de la carte Dehors : la couverture ou le manteau de portage jamais sur le visage (dès qu'il est dans la tenue) ; par forte chaleur avant `heat_under_months` mois, nez et bouche dégagés ; verglas ou neige annoncés dans la suite de la plage (`slippery_weather_codes`, codes WMO d'Open-Meteo), pas de porte-bébé sur sol glissant. Puis les cinq principes de position (`principles`), dépliés d'office avant `guide_open_under_months` mois. Aucune source ne chiffre l'habillage en portage ni ne distingue écharpe, porte-bébé, devant ou dos : la tranche de moins (`band_shift`) reste une suggestion pratique.
- `night.baby_only` : repères du couchage du nourrisson, affichés jusqu'à `baby_until_months`.
- `night.by_age` : repères bornés par l'âge, de `from_months` (inclus) à `until_months` (exclu). De 2 à 3 ans, ni drap ni couette : l'Assurance Maladie dit la couette « utilisable seulement à partir de 3 ans ».

## Tenues au choix

- `outfit.day_styles` : styles de la journée choisis pour l'enfant. `sans_pyjama` remplace le pyjama par son équivalent en vêtements de jour, pas par une couche de moins : un haut (t-shirt pour le pyjama léger, haut ML sinon), un pantalon, et des chaussettes sauf pour le pyjama léger ; dehors comme à la maison ; la nuit ne change pas.
- `outfit.alternatives` : pièces au choix, en touchant une pièce de la tenue (dedans ou dehors, pas la nuit). Une paire (`pairs`) est un équivalent du même rôle (`journee.slots`), de même couverture (`coverage` : haut du corps ou corps entier) et aussi chaude à `max_warmth_gap` près (`journee.warmth`) : le contrôle de la charte refuse les autres. Le choix vaut pour un jour ou toujours (`profile.swaps`, { pièce : { to, day } }) ; le moteur le revérifie chaque jour et ne l'applique pas si le mode de sortie retire ou remplace l'équivalent (en voiture, la couverture par-dessus le harnais reste). Les plans gardent leur calcul : seules les pièces changent de nom. Ne se remplacent pas, avec leur raison : le dessous (`locked_slots` : il se choisit avec `day_styles`), tête, mains et pieds (ce que le ressenti demande), la chancelière (garde-robe), et ce que le mode impose (`locked_items`).
- `outfit.alternatives.wardrobe` : garde-robe réelle. Chaque pièce (gilet fin, gilet, gilet chaud, pull) a sa catégorie de garde-robe (`purchases.categories`, `wardrobe_only` : notée, jamais suggérée à l'achat). Une pièce conseillée qu'il n'a pas dans sa taille devient l'équivalent qu'il a, parmi les seules paires (`pairs`, contrôlées), le plus léger d'abord ; seulement quand le parent a noté au moins une pièce de ces catégories, et après les choix du parent (`profile.swaps`), qui passent devant. Les plans disent ce qui vient de la garde-robe (`wardrobe`) et ce qui manque sans équivalent (`missing`). Les widgets reçoivent ces catégories (`gr` dans la configuration, `WARDROBE_CATEGORIES` dans engine/adapter.js).
- `night.tog_hint.bins[].alternatives` : pour une tranche de chambre, d'autres tenues publiées par un fabricant (`sources`, niveau C), au choix selon la gigoteuse qu'on a. Le choix est gardé pour la tranche (`id`) seulement ; un choix inconnu (retiré des règles) redonne la tenue principale.
- Ce qu'on met sous la gigoteuse s'additionne à son TOG : le contrôle de la charte refuse une tenue de nuit non compensée. Gigoteuse plus légère que la principale : vêtements plus chauds (indices `journee.warmth`) ; plus chaude : vêtements plus légers ; même TOG : une couche fine d'écart au plus. Le jour, un style (et le porte-bébé) couvre autant que le pyjama qu'il remplace : un haut, un pantalon, et des chaussettes pour un pyjama à pieds.
- Tailles : en mois jusqu'à 24 mois, puis en années ; plus de gigoteuse proposée après 36 mois.

## Achats à prévoir et quantités (`purchases`)

Suggestions pratiques, sans portée sanitaire, sur `horizon_weeks` semaines : la catégorie dont la saison arrive (`need_if`) ou dont la taille change, dans la taille qui servira encore `size_lookahead_days` jours plus tard, à prévoir `lead_days` jours avant.

- Quantité conseillée : pour les vêtements de tous les jours (`per_day`), de quoi tenir entre deux lessives plus une pièce de rechange, `per_day` × `wash_days` + `quantities.spare` (7 bodies pour une lessive tous les 3 jours) ; les pyjamas comptent double portés aussi la journée (`per_day_by_style`). Sinon un nombre fixe, `quantity` (deux gigoteuses : une portée, une au lavage), 1 par défaut.
- Une catégorie est proposée tant qu'il en manque dans la taille du moment ou la suivante : la suggestion dit combien (`quantity`, `owned`).
- Gigoteuses (`sleepbags`) : notées par taille et par TOG (`gigoteuse: ['6-18m|2,5']`). Chaque saison a sa catégorie et ses TOG (`togs`), pris dans le tableau de nuit des fabricants (contrôlé par lint) : hiver (`week_tmean_below`) 2 à 3,5 TOG, mi-saison 1 à 2 TOG, été (`week_tmax_at_least`) 0,2 à 1 TOG ; une gigoteuse compte pour chaque saison où son TOG sert. Celles notées avant la 0.16 sans TOG (`legacy`) comptent comme 2,5 TOG (chaude) ou 1 TOG (légère).
- `optional` (le pare-soleil, en poussette, aux semaines d'indice UV 3 ou plus) : un achat facultatif, dit comme tel (« facultatif si la capote suffit à lui faire de l'ombre »), avec une priorité basse pour passer après les autres.
- `suggest_once_noted` (bodies, hauts, pantalons, pyjamas, chaussettes) : proposé seulement quand le parent en a noté dans sa garde-robe ; sans rien noté, on ne sait pas ce qu'il a.

## Pourquoi le créneau idéal (`outing.why`)

Le créneau idéal est celui qui perd le moins de points (`outing.scoring`) à cause de la pluie, du froid, de la chaleur, du vent et du soleil. Le moteur dit ce qui le place devant les autres heures de jour qui restent (`outing.window.why`, et en une ligne `outing.why`) : au plus `max_reasons` causes, les plus nettes d'abord. Une heure écartée (pluie, rafales, fortes chaleurs…) compte pour sa seule cause ; sinon, seuls les écarts d'au moins `min_gain` points comptent, et le soleil seulement à partir de l'indice UV des repères (`relay_triggers.uv_at_least`). Exemples : « Au sec avant la pluie de 12 h · 9° ressentis », « Le plus doux et soleil moins fort qu'à 13 h · 14° ressentis ». Sans écart : « Même temps toute la journée » (le plus tôt l'emporte).

## Partir : la liste de ce qu'on emporte (`sac`)

Pour une sortie loin de chez soi ou une nuit ailleurs (1 à `max_nights` nuits, jusqu'à `days_ahead` jours à l'avance) : `engine/sac.js` fait la liste, rangée par contenant (`groups` : le sac à langer, la valise avec une nuit, le matériel, vos affaires). Suggestions pratiques (messages `pack.*`, tous de type `pratique`), sans portée sanitaire ; le seul repère officiel est celui du couchage, sous la valise (`valise_relays`).

- Le temps vient du moteur : la journée (`evaluate`) de chaque jour de la sortie, calculée avec **la météo de la destination**, dans le mode principal sur place (la poussette d'abord ; le porte-bébé ajoute son matériel, manteau ou couverture de portage et parapluie), et en voiture le premier jour : sa tenue du dehors à mettre en sortant (la tenue du mode principal, moins le siège auto). Le sac reprend du moteur la couche pour plus tard et le chapeau ; le matériel, la protection de pluie ou de soleil de chaque mode.
- Quantités : couches toutes les `diapers.every_h` heures éveillées selon l'âge (la durée moins `night_hours` par nuit), `per_night` par nuit, `spare` de plus ; biberons selon l'intervalle noté par le parent (`bottle.every_h`, choix proposés), les doses de lait plus `spare_doses` ; avec une nuit, `max_with_nights` biberons lavés sur place et la boîte de lait ; repas à la cuillère aux heures de `spoon.meals` comprises dans la sortie ; goûter et gourde à partir de `snack.from_months` et `water_from_months` ; tétines par `pacifier.count`.
- La valise (avec une nuit) : la gigoteuse de la tranche de la chambre de là-bas (`night.tog_hint`, avec la tenue dessous, jusqu'à `sleepbag_until_months`), les vêtements de nuit et de jour un par nuit plus un de rechange, le lit parapluie quand il n'y a pas de lit sur place, le thermomètre de chambre, le babyphone, la toilette.
- Habitudes de l'enfant (`care`, dans son profil, partagées avec l'autre parent) : biberons (ou non), cuillère (dès `spoon.ask_from_months`), tétine, doudou, couches (la question se pose dès `diapers.ask_from_months`, les couches restent supposées en attendant). Une habitude pas notée devient une question dans la liste, à la place de ce qu'elle ajouterait.
- Deux enfants : une même chose n'apparaît qu'une fois, avec la somme des quantités et la part de chacun ; les objets communs (`shared_items` : lingettes, tapis, poussette, babyphone…) ne se comptent pas deux fois.
- `tools/test-sac.js` contrôle les libellés, dessins et messages de chaque objet (`lintSac`) et les cas : sortie de 4 h en voiture, poussette et porte-bébé ; une nuit ; deux enfants ; habitudes pas notées ; hors de la prévision.

## La journée en couches (`journee`)

Habillé une fois le matin pour la journée dehors (la plage horaire des réglages) :

1. Chaque heure reçoit la tranche de son ressenti (décalée par la tendance et le mode de sortie).
2. La journée est découpée en au plus trois périodes d'au moins `min_hold_h` heures : une heure trop couverte coûte `over_weight`, une heure pas assez couverte `under_weight`, un changement `change_cost`. Au départ du matin, jamais moins couvert que la première heure ne le demande.
3. Body et pyjama (ou haut et pantalon) ne changent pas dans la journée (`fixed_slots`) : ceux de la période la plus douce, au plus `base_max_drop` tranche sous ceux du matin (`base_max_drop_under_dessus` sous une combinaison ; 0 après 2 ans, le manteau ne couvrant pas les jambes).
4. Bonnet, moufles, chaussons et chancelière (`extremities`) suivent la tranche ; au soleil, le bonnet devient un chapeau. Combinaison, pull et gilet suivent la chaleur des vêtements (`warmth`, indices pratiques sans portée sanitaire) : en se réchauffant on enlève, en se refroidissant on remet, d'abord ce qui a été enlevé plus tôt.
5. Le sac, `bag.max_items` objets au plus, sans compter bonnet, moufles et chaussons (`bag.pocket_slots`, ils tiennent dans une poche) : la couche à remettre plus tard, la couche du dessus à pied ou en voiture, la protection contre la pluie (`bag.rain_prob_at_least`), un chapeau au soleil, puis ce qui manquerait aux heures plus fraîches. Un changement ne remet que ce qui est porté ou dans le sac.
6. Le geste à rappeler (`check`) et les alertes officielles qui passent avant le plan dans le widget (`widget_urgent_relays`).

## Avant toute diffusion publique

- Relire chaque source qui n'est pas marquée `lu` (le runner en affiche la liste).
- Faire relire les textes par un professionnel de santé et par un juriste.
- Comparer les tableaux TOG de trois marques vendues en France.
