# Belege Übungsdarstellung 2, Paket X2

Je Aussage die Fundstelle (Zitat-Bruchstück, Original englisch). Abruf am 12.11.2026. Abrufart: **curl** = Seite vollständig gelesen; **WebFetch** = Zusammenfassung der Seite mit Wortlaut-Abfrage (Seite sperrt curl oder Robots), Original gegenlesen. Quellen-Index wie in `belege` des Datensatzes.

## Goblet Squat (`src/data/exvis2.x2.js`)

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | ACE Exercise Library, Goblet Squat (acefitness.org/…/362/goblet-squat) | WebFetch (curl vom WAF blockiert) |
| 1 | NASM Exercise Library, Goblet Squat (nasm.org/resource-center/exercise-library/goblet-squat) | curl |
| 2 | NASM Blog, „How to Perform Goblet Squats“ (nasm.org/resource-center/blog/training/how-to-perform-goblet-squats; „Published: 2022 \| Updated: August 2026“). Die alte Adresse blog.nasm.org/how-to-perform-goblet-squats leitet auf eine tote Seite (404) weiter und steht nicht mehr im Datensatz | curl, ganze Seite gelesen am 12.11.2026 (200) |
| 3 | Human Kinetics, Auszug K. Carr „Prescribing Movement as Medicine“ (kein Verband) | curl und WebFetch |
| 4 | Training & Conditioning, „Starting with the Goblet“, 2017 (Fachzeitschrift, kein Verband) | WebFetch (curl von Cloudflare blockiert) |

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | Oberschenkel und Gesäß | [1] „Quadriceps – primary mover“, „Glutes – assist in hip extension“; [2] „mainly work the quads and glutes“; [0] „Butt/Hips, Legs - Thighs“ |
| punkt.1 | Hantel senkrecht vor der Brust, Hände unter dem oberen Ende, Brusthöhe | [0] „vertical position directly in front of the chest“; [1] „vertically at chest height … cupping the top of the weight“, „Keep the weight secure at chest height during the entire movement“ |
| punkt.2 | Ellbogen nah an den Rippen | [0] „Keep the elbows close to the rib cage“ |
| punkt.3 | Brust aufrecht, Rücken gerade; Hantel vor der Brust hilft aufrecht zu bleiben (Abnahme G-1; „Rücken und Schienbeine parallel“ entfernt, steht in keiner abgerufenen Quelle) | [0] „the back straight while lowering“; [1] „keeping your chest upright“, FAQ „anterior load … requires upright torso positioning“ (Angabe aus der Abnahme, Wortlaut dort); [4] „keep your chest up and back straight“ |
| punkt.4 | Knie folgen den Füßen, nicht nach innen | [1] Fehler „Allowing knees to cave inward (valgus)“; [2] „Knees caving in: cue ‚knees track over the toes‘“. „Von vorn am besten sichtbar“ ist Bildhilfe des Bauers, nicht Quellenaussage |
| punkt.5 | Füße flach, Gewicht Richtung Fersen | [1] „Position your weight toward your heels“; [4] „keeping your feet flat on the floor“ |
| ablauf.1 | Füße hüft- bis schulterbreit; Zehen nach vorn; Hände unter dem oberen Ende; Bauch anspannen | [1] „feet hip-width apart“; [0] „about shoulder-width apart“; [2] „feet hip- to shoulder-width, toes pointing straight ahead to slightly out“, „Cue them to brace“; [3] „toes pointing straight ahead“; [1] „Engage your core“; [3] „Brace your abdominals tightly“. ablauf.1.a (Atmung): [2] „Loss of brace: cue a breath and tight core before each rep“; UVM Health, Back Squats (LD_3738981, nicht im Datensatz geführt): „Breathe in while you bend your knees.“ |
| ablauf.2 | Knie und Hüfte beugen; kontrolliert, ohne Ruck | [1] „bending your knees and hips“, Fehler „Jerky or uncontrolled movements, which increase injury risk“; [3] „lower yourself downward with control“; [0] Ellbogen an den Rippen |
| ablauf.3 | Oberschenkel etwa parallel; Ellbogen innen an die Knie | [1] „thighs are approximately parallel to the floor“; [3] „femurs are parallel to the floor and your elbows come to the inside of your knees“; [4] „Brush your elbows down the inside of your legs“ |
| ablauf.4 | Fersen in den Boden, aufrecht aufstehen, Hantel auf Brusthöhe | [1] „Drive through your heels to stand upright“; [0] „push both feet into the floor“; [4] „Push yourself back up through your heels and stand tall“ |
| tiefe | So tief, wie Rücken gerade und Füße flach; Orientierung parallel; tiefer nur bei Beweglichkeit; bei Rundung nicht tiefer | [4] „Go as low as you can while keeping your feet flat“; [1] „approximately parallel … or deeper if mobility allows“; [2] „as deep as the client can go without the low back rounding“; [0] „back straight while lowering“ |
| fehler.1 | Oberkörper zu weit vorn: mehr Belastung unterer Rücken; fix: Brust aufrecht, Hantel als Gegengewicht (Abnahme G-2, Parallel-Satz entfernt) | [1] „Leaning excessively forward … increases lower back strain“; [2] „Excessive forward lean: the front load naturally uprights the torso, coach the client to ‚stay tall‘ and let the weight counterbalance.“ |
| fehler.2 | Hantel weit vor dem Körper: Gewicht wandert vom Körper weg, Brust sinkt nach vorn (Abnahme G-3, Satz „kann den unteren Rücken belasten“ entfernt); fix: Brusthöhe, Ellbogen nah | [1] „Drooping the chest or allowing the weight to drift away from the body“ (Angabe aus der Abnahme); [0] Ellbogen an den Rippen |
| fehler.3 | Zu tief: unten rundet sich der untere Rücken (Abnahme G-4, „Becken kippt weg“ entfernt); nicht tiefer | [2] „as deep as the client can go without the low back rounding“ (G-4: „Unten rundet sich der untere Rücken. Dann bist du zu tief.“ ist daraus abgeleitet) |
| abbruch.1, .2, .4 | Schmerz, Ausstrahlen, Taubheit, Schwindel | keine Quelle nennt sie: Plan-Regel (`regel`) |
| abbruch.3 | Technikverlust: Rücken rundet, Knie nach innen | [2] „without the low back rounding“, „Knees caving in“; [1] „knees to cave inward“. Das Abbrechen daraus ist Plan-Regel |
| abweichung | ACE „hips are below the knees“ gegen NASM/HK parallel; Fußbreite; Zehen: Human Kinetics „toes pointing straight ahead“, NASM-Blog [2] „toes pointing straight ahead to slightly out“ und „Feet turning out: reset to straight-ahead“, [4] „toes pointed slightly out“; die Darstellung wählt „nach vorn“ (vorsichtigere Angabe) | siehe oben |
| abbruch.note | Anhaltender Schmerz in Knie, Hüfte oder Rücken: Übung anpassen; hält er an, Arzt oder Physiotherapie (NG-3) | [2] „Persistent knee, hip, or back pain during squatting is a signal to modify and, if it continues, to refer to a physician or physical therapist“ |

Nicht belegt, weggelassen: Fehlbild „Knie fallen nach innen“ und „Füße nach außen“ (Seitenansicht kann sie nicht zeigen), „Fersen heben ab“ (Fußmodell kennt keine angehobene Ferse am Standbein).

## Ausfallschritte

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | ACE Exercise Library, Lunge (acefitness.org/…/363/lunge) | curl (Seite lesbar) und WebFetch |
| 1 | University of Calgary, SHRED Injuries, Lunges (ucalgary.ca/shred-injuries/all-sports/ice-hockey/lunges), Eishockey-Seite | curl, ganze Seite gelesen |
| 2 | Hattiesburg Clinic, Patientenanleitung „Lunge (Dumbbell)“ (Anbieter VHI) | curl, ganze Seite gelesen (ein Satz) |
| 3 | Cleveland Clinic, „Lunges: Muscles Worked“ (health.clevelandclinic.org/lunges-muscles-worked) | WebFetch (curl lieferte keinen Text) |
| 4 | University of Vermont Health Network (UVM Health), „Lunges Using Free Weights“ (uvmhealth.org/wellness-prevention/health-resources-tools/LD_3738994; Klinik, Inhalt UpToDate, zuletzt geprüft 04.06.2024) | curl, ganze Seite gelesen am 12.11.2026 |
| 5 | NSCA, Personal Training Quarterly 4.4, „The Undervalued Lunge“ (Joni Boyd, Katy Milton; dxpprod.nsca.com/contentassets/…/ptq-4.4.9-the-undervalued-lunge.pdf) | WebFetch am 15.11.2026, Wortlaut in Stücken bis 120 Zeichen. Die Artikelseite auf nsca.com gab nur die Einleitung ohne die Zitate, deshalb steht die PDF-Adresse in `quellen`. |
| 6 | ACE Exercise Library, „Forward Lunge“ (Id 94, ohne Gerät; acefitness.org/…/exercise-library/94/forward-lunge/) | WebFetch am 15.11.2026, Schritt 3 in Stücken, Wortlaut. Steht in `quellen`, weil `abweichung` sie nennt. Trägt seit der Behebung nach der Abnahme (AS-1) einen Beleg bei `fehler.2`. |
| 7 | NFPT, „12 Common Exercise Form Mistakes“ (Erin Nitschke; nfpt.com/12-common-exercise-form-mistakes/), Abschnitt „11. Lunge“ | WebFetch am 15.11.2026, Wortlaut in Stücken. Steht in `quellen`, weil `abweichung` sie nennt. Trägt keinen Beleg. |

Cleveland Clinic [3] und ACE Lunge [0] am 15.11.2026 neu abgerufen (WebFetch, Wortlaut in Stücken). Aus dem Wortlaut stammen die Zitate unten, die als Wortlaut gekennzeichnet sind.

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | Oberschenkel, Gesäß, Beinbeuger | [3] „Quadriceps, hamstrings, gluteal muscles, erector spinae, adductors“ (Zusammenfassung) |
| punkt.1 | Oberkörper aufrecht, Rücken gerade, Brust und Kopf oben, Blick geradeaus, nicht in der Taille beugen | [3] „Never bend at your waist. Keep your chest and head up, looking straight ahead.“; [0] „Keep the back straight and step forward with the right leg.“; [1] „Torso upright“; [2] „head up, back straight“; [5] „The torso should be straight and the abdominals should be tight.“ (NSCA, im PDF am 15.11.2026 abgerufen; die Artikelseite trägt den Satz nicht); NP4-1 (X4a-E9), Satz „Spann den Bauch an und mach kein Hohlkreuz“: [6] ACE Id 94, Schritt 1, Wortlaut „without arching your low back, and \"brace\" (engage your abdominal/core muscles) to stiffen your spine.“ (Hohlkreuz und Bauch). Bauch an auch [5]. NFPT [7] trägt „kein Hohlkreuz“ nicht: „If the back remains rigid, this can increase the arching of the low-back.“ sagt etwas anderes (starrer Rücken verstärkt das Hohlkreuz); NFPT steht deshalb nicht bei `punkt.1`. |
| punkt.2 | Knie über dem Knöchel, nicht über die Zehen, nicht nach innen (AS-E2: „Schienbein senkrecht“ entfallen; Abnahme L-2) | [5] „Make sure the front knee is directly above the ankle and not over the toe.“ (Knie über Knöchel, nicht über Zehen); [5] „Make sure the front foot and knee are pointed straight forward while performing a lunge.“ (nach innen, sinngemäß); [3] Wortlaut: „Your front shin should be vertical and your front knee should be pushed outward,“ (das Schienbein: Widerspruch, siehe Zeile „Widersprüche“); [3] „Avoid taking too short or too long a stride by making sure your lunging knee never goes past your toes.“; [1] „Knee stacked over ankle“, „Avoid knee collapsing inward … push knee out towards pinky toe“ (laut Abnahme); [4] „Do not let your front knee bend over the toes.“ |
| punkt.3 | Hüfte sinkt; vorderes Knie etwa 90 Grad | [3] „sink into your hips“, „front knee … about 90 degrees“; [1] „90-degree angle at both front and back knee“; [2] „until thigh is parallel to floor“; [4] „Keep your left knee bent forming a 90-degree angle.“; [5] „lower the hips until both knees are bent at about a 90-degree angle, if possible.“ |
| punkt.4 | Hinteres Knie Richtung Boden, setzt nicht auf | [0] „lower the left knee towards the floor“; [1] „Keep the back knee raised slightly above the ice“; [4] „Do not let your right knee touch the floor.“ |
| punkt.5 | Arme seitlich gestreckt, Handflächen zueinander, je eine Hantel | [0] „palms facing each other and the arms straight down by the side“ |
| ablauf.1 | Füße hüftbreit, Hanteln, Arme seitlich | [0] „feet hip-width apart and grip one dumbbell in each hand“ |
| ablauf.2 | Schritt nach vorn, nicht zu kurz/lang, Fußspitzen nach vorn | [0] „step forward“; [3] Wortlaut: „Avoid taking too short or too long a stride …“; [1] „Both feet pointing forward“; [5] „Make sure the front foot and knee are pointed straight forward while performing a lunge.“ |
| ablauf.3 | Rücken gerade, Brust/Kopf oben, hinteres Knie Richtung Boden, vorderes Knie bis etwa 90; Beim Absenken einatmen (Abnahme L-3, ablauf.3.a) | [0], [1], [3] wie oben; [2] „bending same leg until thigh is parallel“; [4] „Breathe in when you lower yourself towards the floor.“ |
| ablauf.4 | Vorderen Fuß in den Boden, aufstehen, Füße zusammen; Beim Aufrichten ausatmen, Luft nicht anhalten (ablauf.4.a) | [0] „push the right foot into the ground to stand up by bringing both feet back together“; [4] „push through the left heel and straighten the left leg“, „Breathe out when you stand back up.“, „Be sure you do not hold your breath when exercising.“ |
| tiefe | angenehmer Umfang; Orientierung 90 Grad / parallel; hinteres Knie setzt nicht auf | [0] „Descend to a comfortable range of motion“; [3] 90 Grad; [2] parallel; [1] Knie über dem Boden; [5] „lower the hips until both knees are bent at about a 90-degree angle, if possible.“ (AS-3, Abnahme AS-Quellen: NSCA nennt etwa 90 Grad an beiden Knien, daher Index 5 bei `tiefe`; `abweichung` nennt NSCA beim vorderen und beim hinteren Knie) |
| fehler.1 | Oberkörper zu weit nach vorn gebeugt (Titel seit AS-E3); häufiger Fehler; fix aufrecht | [3] Wortlaut: „Some of the most common mistakes with lunges are that people bend their torso too far forward,“; [5] Fehler „Forward Torso Lean“: „the torso can lean forward during the downward phase, even if the lower body is performing the correct technique (5).“; Abhilfe [5] „Ensure that the torso maintains and upright in an erect posture with the abdominals engaged, chest lifted, and shoulders and back are down.“ (Schreibweise wie im Text); fix wie punkt.1. **Eine Begründung (Folge für den Körper) nennt die Quelle nicht, der Text nennt keine.** |
| fehler.2 | Knie über die Zehen; Ursache kann ein zu kurzer Schritt sein oder eine Hüfte, die beim Absenken nach vorn statt gerade nach unten geht (AS-1, Abnahme AS-Quellen; vorher „Schritt oft zu kurz“, das trug keine Quelle); fix: Schritt größer, Hüfte gerade runter und hoch, Knie über dem Knöchel | `why`: [5] Fehler „Forward Knee Movement in Downward Phase“; [5] „Quite often, the lunge is plagued from the start due to a stride length that is too short.“ Den Zusammenhang von zu kurzem Schritt und Knie über den Zehen trägt NSCA nicht (der Text sagt das nicht), sondern [3] Wortlaut „Avoid taking too short or too long a stride by making sure your lunging knee never goes past your toes.“ `fix`: [5] „Specifically, the distance between the front foot and back foot should be a length greater than a walking stride.“ (am 15.11. abgerufen: „…a length that is greater than a walking stride.“); [5] „Once in the appropriate starting position, the hips should move down and up in a straight line.“; [5] „Make sure the front knee is directly above the ankle and not over the toe.“ Das Fehlbild zeigt Knie vor den Zehen und einen kürzeren Schritt. Nachtrag AS-1 (Abnahme AS-Quellen, eigener Abruf): Das „oft“ als Ursache trägt keine Quelle; die Verbindung von [5] und [3] war eine Annahme des Plans. Neu belegt `why` („Ursache kann ein zu kurzer Schritt sein“: [3] Wortlaut „Avoid taking too short or too long a stride by making sure your lunging knee never goes past your toes.“; „Hüfte, die beim Absenken nach vorn geht“: [6] Wortlaut „focus more on dropping your hips towards the floor rather than driving your hips forward. This will help control the amount of forward movement of your shinbone …“) und `fix` ([5], [6]). Belege `fehler.2`: [1, 3, 5, 6]. |
| Widersprüche | Oberkörper und Schienbein (AS-E4) | **Oberkörper:** [5] gerade und aufrecht, Vorbeugen ist ein Fehler; [3] „Never bend at your waist.“; [0] „Keep the back straight“. Dagegen [6] Wortlaut „While lunging, simultaneously, bend forward at your hips, maintaining a flat back.“ und [7] Wortlaut „The torso should lean only slightly forward (rather than keeping the back completely and rigidly straight up and down).“ **Schienbein:** [5] Knie direkt über dem Knöchel, nicht über den Zehen (zum Schienbein sagt NSCA nichts); [3] „Your front shin should be vertical“. Dagegen [6] Wortlaut „… until your front thigh becomes parallel with the floor and your tibia (shinbone) is in a slight forward lean.“ Nachtrag AS-2 (Abnahme AS-Quellen, eigener Abruf): [7] Wortlaut „If the back remains rigid, this can increase the arching of the low-back.“ (NFPT; `abweichung` nennt es seitdem: ein ganz starr senkrechter Rücken kann laut NFPT das Hohlkreuz im unteren Rücken verstärken). [6] Wortlaut „focus more on dropping your hips towards the floor rather than driving your hips forward.“ (ACE Id 94; Beleg bei `fehler.2`). Welche Angabe die vorsichtigere ist, sagt keine Quelle. Es gilt aufrecht und Knie über dem Knöchel. Das ist eine Entscheidung der Planung, keine Aussage einer Quelle: (1) Der Datensatz zeigt die Übung mit Kurzhanteln, und ACE mit Kurzhanteln [0] sagt nur „Keep the back straight“; das Vorbeugen und das geneigte Schienbein stehen in der Anleitung ohne Gerät. (2) NSCA und drei der fünf bisherigen Quellen sagen es so. (3) Bild und abgenommene Texte bleiben dann unverändert. |
| abbruch.1 | Schmerz im Gelenk, Knie, unterer Rücken | [3] „If you feel joint, knee, or lower back pain, stop the exercise and re-evaluate your form“ |
| abbruch.2, .3, .4 | Ausstrahlen/Taubheit, Technikverlust, Schwindel | Plan-Regel (`regel`) |
| abbruch.note | Abbrechen, Technik prüfen, bei anhaltendem Schmerz Fachperson; zuerst ohne Gewicht üben | [3] „If pain persists, consult a sports medicine physician or athletic trainer“; [4] „Try this exercise without any weights first before doing this exercise with weights.“, „If you do get sharp pains, stop what you are doing.“ |
| abweichung | Start (Schritt nach vorn gegen Schrittstellung), Fußbreite, Tiefe, hinteres Knie 90 (Calgary) gegen 45 (Cleveland); seit AS-E4 dazu Oberkörper und Schienbein (sieben Punkte) | siehe oben, Zeile „Widersprüche“. Seit der Behebung nach der Abnahme beginnt der Text mit „Diese Punkte weichen ab.“ (AS-4, vorher „Sieben Punkte“; die Zahl ließ sich nicht nachzählen). Tiefe und hinteres Knie nennen NSCA (AS-3, [5]). |
| sub | Zusatz (Abnahme): Figur zeigt Absenken und Aufrichten in der Schrittstellung, der Schritt steht im Ablauf | Bildaussage, keine Quellenaussage |

Nicht abrufbar: nichts. Alle fünf Seiten (NSCA-PDF, ACE 94, ACE 363, NFPT, Cleveland Clinic) waren am 15.11.2026 abrufbar. Zitate sind Stücke aus dem Abruf-Werkzeug, keine ganzen Seiten.

Nicht belegt, weggelassen: Tempo (keine Quelle), Fehlbild Knie nach innen (nur von vorn sichtbar). Schwach: Cleveland-Clinic-Text nur als WebFetch-Zusammenfassung; Calgary-Seite ist eine Eishockey-Trainingsseite (Uni), VHI-Anleitung nur ein Satz.

## Bulgarian Split Squat

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | NASM Exercise Library, Bulgarian Split Squat | curl, ganze Seite gelesen |
| 1 | NFPT (National Federation of Professional Trainers), „How To Do Rear Foot Elevated Split Squats“, 10.08.2025 (Verband, Blogbeitrag eines Trainers) | curl, ganze Seite gelesen |
| 2 | Saint Francis University Athletics, „Split Squat w/ rear foot elevated (RFE)“ (Kraft-und-Kondition-Seite einer Hochschule) | curl, ganze Seite gelesen |

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | fortgeschritten; hinteres Bein nur Stabilität; Oberschenkel und Gesäß vorn | [0] „intermediate to advanced movement“, „Quadriceps … Glutes“; [1] „the rear foot is used only for stability“ |
| punkt.1 | Brust aufrecht, Rippen unten, Bauch an | [0] „keeping your chest upright“; [1] „Keep your torso upright, ribs down, and abs engaged.“ |
| punkt.2 | vorderes Knie in Linie mit den Zehen, nicht zu weit über den Fuß, nicht nach innen | [1] „Your knee should be aligned with the toes at the start position.“, „too close and your right knee will track too far over the foot“; [0] Fehler „front knee to cave inward (valgus)“. „Am besten von vorn“ ist Hinweis des Bauers |
| punkt.3 | Rist auf der Bank, Schnürsenkel unten | [0] „elevated on the bench with toes pointing downward“; [1] „resting the shoe laces on top“; [2] „with your laces down“ |
| punkt.4 | Gewicht auf dem ganzen vorderen Fuß, hinteres Bein nur Gleichgewicht | [0] „weight distributed across your foot“; [1] „the rear foot is used only for stability“ |
| punkt.5 | Bewegung senkrecht, kein Wippen | [1] „See-sawing motion (the movement should be vertical)“ |
| ablauf.1 | Rücken zur Bank, Fuß hinten, Abstand, Hände/Hanteln, Bauch an | [0] „Stand facing away from a bench“, „hands on your hips or holding dumbbells at your sides“, „Engage your core“; [1] „too close … too far and you will limit hip flexion“; [2] „laces down“ |
| ablauf.2 | vorderes Knie und Hüfte beugen, Brust aufrecht, Gewicht über vorderem Bein, langsam | [0] „bending your front knee and hip, keeping your chest upright and your weight centered over your front leg“; [1] „Slowly lower down to start“ |
| ablauf.3 | vorderer Oberschenkel parallel, vordere Ferse bleibt am Boden (Abnahme S-1; „Gewicht auf der vorderen Ferse“ entfernt, widersprach punkt.4) | [0] „front thigh is approximately parallel to the floor“; [2] „Keeping the weight through your front heel“ (so gelesen: Ferse am Boden), „push your hips back and down“ |
| ablauf.4 | Vorderes Bein drücken, neutrale Wirbelsäule, alle Wdh. mit einem Bein | [0] „Drive through your front leg to stand upright“, „Complete all repetitions on one leg“; [1] „maintaining a neutral spine“ |
| tiefe | parallel oder Knie 90 Grad; neutral | [0] parallel; [2] „front knee is at 90° angle“; [1] „maintaining a neutral spine“ |
| fehler.1 | Oberkörper vor: Gewichtsverlagerung, Rückenbelastung; zu viel Gewicht | [0] „Leaning excessively forward, which shifts weight distribution and increases lower back strain“, „excessive weight that compromises balance or allows excessive forward lean“ |
| fehler.2 | Knie schiebt weit über den Fuß; oft steht der Fuß zu nah an der Bank (Abnahme S-2: Bild zeigt nur das Knie, nicht den Abstand); Fuß weiter vor, Knie in Linie | [1] „Set up too close or too far away“, „too close and your right knee will track too far over the foot“ |
| fehler.3 | Hohlkreuz; Rippen unten, Bauch an, neutral | [1] „hyperextension of low back“, „ribs down, and abs engaged“. Eine Folge nennt die Quelle nicht, der Text nennt keine |
| sub (Zusatz) | Zuerst Split Squat mit beiden Füßen am Boden beherrschen | [1] „Split Squats (both feet on floor) should be mastered first“ (laut Abnahme) |
| Startpose (Nachprüfung NS-2) | Hüfte steht senkrecht über ihrer tiefsten Stellung (x 108,8 gegenüber 108,9; Hüftweg unter 1 Einheit), vorderes Bein im Start leicht gebeugt (Knie 24 Grad) | Bildaussage zu punkt.5: [1] „the movement should be vertical“ |
| Pose tiefster Punkt (Abnahme S-3) | vorderes Schienbein 15 Grad, Rumpf 12 Grad nach vorn; Gewicht über dem vorderen Bein. Schwerpunkt-Anteil des vorderen Beins 77 Prozent (Hebelregel über die Knöchel), Prüfschwelle 75 Prozent | Bildaussage. Die Schwelle ist eine Annahme der Prüfung, keine Quelle nennt eine Zahl. Quellen: [0] „weight centered over your front leg“, [1] „the rear foot is used only for stability“, [2] „push your hips back and down“ |
| abbruch.* | Schmerz, Ausstrahlen, Taubheit, Technikverlust, Schwindel | Plan-Regel (`regel`) |

Nicht belegt, weggelassen: Atmung (keine BSS-Quelle), Bankhöhe (Bildhilfe), „Zu weit“ als Fehlbild (Figur verankert den vorderen Fuß, die Bank steht fest), Knie nach innen (nur von vorn sichtbar). Schwach: Beleg `ablauf.1` bündelt drei Quellen mit leicht verschiedenen Formulierungen; „kontrolliert“ fehlt, NASM und Saint Francis nennen kein Tempo.

## Kurzhantel Rudern einarmig

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | NFPT (National Federation of Professional Trainers), „One Arm Dumbbell Rows“, Robert Bovee, 11.08.2025 | curl, ganze Seite gelesen |
| 1 | NFPT, „Proper Form for a One-Arm Dumbbell Row“, Erin Nitschke, 09.08.2025 | curl, ganze Seite gelesen |
| 2 | University of Evansville Athletics, „Single Arm Dumbbell Row“ (gopurpleaces.com/sports/2009/6/8/GEN_0608091327.aspx?id=177; Hochschul-Sportseite) | Seite sitzt hinter einer Bot-Sperre (Incapsula); ich habe sie nicht umgangen. Gelesen über WebFetch (Zitate je höchstens 125 Zeichen), Abnahme (Opus) hat sie mit curl ganz gelesen |

Quellen 0 und 1 stammen vom selben Verband und sind nicht unabhängig; Quelle 2 (Hochschule) bestätigt die Kernpunkte unabhängig. Eine NASM-Seite und eine ACE-Seite waren nicht abrufbar (nasm_dbrow: Fehlerseite; ACE: Wartungsseite/client_error).

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | oberer Rücken (Latissimus, Rautenmuskeln), Schultern und Bizeps sekundär | [0] „primary muscles … latissimus dorsi and rhomboids. The secondary muscles … shoulders and biceps“ |
| punkt.1 | Rücken parallel bzw. leicht darüber; Oberkörper ruhig, nicht drehen, nicht stark durchdrücken | [0] „Your back must be parallel to the floor.“, „Do not twist your upper body“, „Do not excessively arch your back“; [1] „torso is slightly above parallel to the floor“; [2] „keep back straight and chest up with no movement in the torso“ |
| punkt.2 | Brust raus, Schultern zurück und unten; Schulterblatt zur Wirbelsäule | [0] „Keep your chest out and shoulders back“; [1] „Pull the shoulders back and down away from the ears, shoulder blades stabilized, chest lifted“, „retracting the shoulder blade toward the spine“ |
| punkt.3 | Ellbogen führt, nah am Körper; oben höher als Oberkörper | [0] „Keeping your elbow close to your body“; [1] „leading with the elbow“, „The elbow will be higher than the torso.“; [2] „keeping the movement close to the side of the body“ |
| punkt.4 | Unterarm senkrecht, Handgelenk neutral, nicht einrollen | [1] „The forearm should remain perpendicular to the floor …, and the wrist and hand should remain neutral“; Fehler „Curling (flexing) the wrist“ |
| punkt.5 | Nacken neutral, Blick zum Boden etwa 5 Fuß von der Bank | [1] „Gaze should be cast on the floor about 5 feet away from the bench.“; Fehler „Hyperextending the neck or flexing the neck too far forward“ |
| ablauf.1 | Knie und Hand auf Bank, anderer Fuß am Boden, neutraler Griff, Arm gestreckt, Schulterblatt, Brust, Bauch | [0] „Place your left knee on a flat bench …“; [1] „Alternatively, place one knee on the bench.“, „neutral grip“, „engaging the core“ |
| ablauf.2 | Schulterblatt zuerst, Ellbogen führt, nah am Körper, kein Schwung | [1] „Initiate the movement by retracting the shoulder blade“, „do not use momentum“; [0] „elbow close to your body“ |
| ablauf.3 | Hüfte oder seitliche Brust, Ellbogen höher | [0] „up to your hip“, „mid rib area“; [1] „side of the outer chest or rib cage area. The elbow will be higher than the torso.“ |
| ablauf.4 | langsam, kontrolliert, Oberkörper ruhig, Arm gestreckt, Schulter fällt nicht, Seite wechseln | [1] „Slowly and in a controlled fashion“, „Maintain the torso position“, „fully extended“; [0] „Do not let your shoulder drop“, „Reverse the positioning for the left side“ |
| tiefe | voller Bewegungsumfang; Oberkörper ruhig | [1] Fehler „Not using a full range of motion“, „elbow fully extended“; [0] „Do not twist your upper body“ |
| fehler.1 | runder Rücken | [1] „Common Errors: Rounding the back“; [2] „Common Error: Bending the back and twisting the torso while lifting.“ |
| fehler.2 | Nacken überstreckt | [1] „Hyperextending the neck“ |
| fehler.3 | Hohlkreuz, Verletzung des Rückens | [0] „Do not excessively arch your back … can result in injury to your back.“ |
| abbruch.* | Schmerz, Ausstrahlen, Taubheit, Technikverlust, Schwindel | Plan-Regel (`regel`) |

Nicht belegt, weggelassen: Atmung, Sekundenangabe (Bovee 2 bis 3 s, Nitschke nur „langsam“, daher „langsam und kontrolliert“), Fehlbilder Drehen, Schwung und Schulter fällt ab (Seitenansicht zeigt sie nicht), Abstände von Hand und Fuß zur Bank (Bildhilfe). Schwach: Blick 1,5 m, Unterarm senkrecht und Handgelenk stehen nur bei Nitschke. Evansville stützt nur die Hand auf der Bank (Abweichung im Text vermerkt). Bei Drehen und Schwung ist die Darstellung auf Text beschränkt.

# Belege Übungsdarstellung 2, Paket X3a (`src/data/exvis2.x3.js`)

Abruf am 13.11.2026 (Sonnet-Agent). Abrufart in diesem Paket: **Zusammenfassung** = nur die Antwort des Abruf-Werkzeugs (WebFetch, Zusammenfassung der Seite mit Wortlaut-Abfrage) gelesen, **nicht** das Original. Die Zitate unten sind Bruchstücke aus dieser Zusammenfassung (Original englisch, höchstens 15 Wörter). Die Abnahme muss das Original gegenlesen. Kein Umgehen von Sperren (kein curl, kein Archiv).

## Liegestütze

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | ACE Exercise Library, Push-up (acefitness.org/resources/everyone/exercise-library/41/push-up/; Verband) | nur Zusammenfassung |
| 1 | NASM Exercise Library, Push-Up (nasm.org/resource-center/exercise-library/push-up; Verband) | nur Zusammenfassung |
| 2 | Cleveland Clinic, „How to Do a Push-Up“ (health.clevelandclinic.org/how-to-do-a-push-up; Klinik) | nur Zusammenfassung |
| 3 | Human Kinetics, „Proper push-up form“ (us.humankinetics.com/blogs/excerpt/proper-push-up-form; Buchauszug, kein Verband) | nur Zusammenfassung |

Nicht lesbar: NASM-Blog „Proper Push-Up Form and Technique“ (nasm.org/resource-center/blog/training/proper-push-up-form-and-technique-a-complete-guide). Die Abruf-Anfrage wurde nicht freigegeben („PROVENANCE_REQUIRED“); nicht erneut versucht, nicht umgangen. Die ACE-Seite 40 („push up“) ist laut Abruf eine Seite zum Medizinball-Liegestütz; sie steht nicht in den Quellen, nur die Seite 41.

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | Brust, Trizeps; Schultern und Bauch helfen | [1] „Primary: Pectoralis major and triceps brachii“, Sekundär Schulter, Rumpf; [0] „Arms, chest, shoulders“ |
| punkt.1 | Körper eine Linie, Hüfte weder durchhängend noch hoch | [1] „Keep a straight line from head to heels with a neutral spine“; [0] „no bend at the hips or knees“, „Do not allow your low back to sag or your hips to hike upwards“; [2] „Keep the head, abdomen, and spine in line“ |
| punkt.2 | Hände flach unter den Schultern, etwa schulterbreit, Finger nach vorn | [0] „palms flat, shoulder-width apart, with fingers facing forward“; [2] „directly below your shoulders“; [3] „about shoulder-width apart“. NASM [1] „a bit wider than shoulder width“ steht in `abweichung` |
| punkt.3 | Ellbogen nah am Körper, schräg nach hinten; weit außen belastet die Schulter | [2] „Keeping your elbows by your side“, „too much stress on your shoulder“; [1] „about 45 degrees from your body“, „increases shoulder stress“; [3] „elbows should be pointed toward your toes“. „Von der Seite nicht zu sehen“ ist Bildaussage des Bauers. ACE [0] („Let your elbows flare outward“) widerspricht, steht in `abweichung` |
| punkt.4 | Kopf in Linie mit dem Rücken, Blick zum Boden | [0] „keep your head aligned with your spine“; [3] „neutral alignment with your head and neck; look at the floor“ |
| punkt.5 | Bauch und Gesäß anspannen | [0] „Brace your core, squeeze your glutes and quads“; [1] „Brace your core“; [2] „Tighten your butt and stomach“; [3] „Tighten your abdominal and glute muscles“ |
| ablauf.1 | Hände unter Schultern, Beine gestreckt, Zehen, Bauch und Gesäß an | [0] „Place your palms flat“, „point your toes toward your shins“ (Zusammenfassung); [1] „Start in a plank position“; [2] „Lift your knees and straighten your legs into a plank“ |
| ablauf.2 | Ellbogen beugen, Körper als Ganzes, Ellbogen nah, kein Ruck; Einatmen | [0] „Lower your body … keeping your torso rigid“; [1] „Using jerky movements or momentum“ als Fehler; [2] „bend your elbows and lower“; [3] „Inhale and lower“ |
| ablauf.3 | Brust fast am Boden, Linie bleibt | [1] „until your chest nearly reaches the floor“; [0] „until your chest or chin touches the floor“; [3] „within 4 inches of the floor“ |
| ablauf.4 | Boden wegdrücken, Linie bleibt, Arme fast gestreckt, nicht durchdrücken; Ausatmen | [0] „think about pushing the floor away from you“, „press until your elbows are fully extended“; [1] „Avoid locking out your elbows at the top“; [3] „Press up until your arms are nearly straight, stopping short of locking“, „Exhale as you slowly push up“ |
| tiefe | so tief, wie die Linie hält; Orientierung Brust fast am Boden; nicht abfedern | [1] Sicherheitshinweis: Tiefe nach Beweglichkeit, nicht so tief, dass die Wirbelsäule aus der Linie geht oder man unten abfedert (Zusammenfassung, kein Wortlaut); [0], [2] Brust oder Kinn am Boden; [3] 4 Zoll |
| variante | auf den Knien, Hände erhöht oder an der Wand | [1] „Beginners can perform modified push-ups on their knees“ (Zusammenfassung nennt Knie, Bank, Wand) |
| fehler.1 | Hüfte hängt durch; Bauch und Gesäß anspannen | [1] „Letting the hips sag, which signals core disengagement“; [3] „Sagging lower back: Tighten your abdominal and glute muscles“; [0], [2] Hüfte nicht durchhängen lassen |
| fehler.2 | Hüfte zu hoch | [0] „Do not allow … your hips to hike upwards“. Nur ACE nennt es. Die Korrektur („auf der Linie zwischen Schulter und Knöchel“) ist Bildaussage aus „straight line“ [1] |
| fehler.3 | Kopf hängt | [3] „Lift your head until the back of the head is in line with the shoulders.“; [0] Kopf in Linie mit der Wirbelsäule |
| abbruch.3 | Technikverlust: Hüfte hängt oder hoch, Schwung | [0], [1] Fehlerlisten; das Abbrechen daraus ist Plan-Regel |
| abbruch.1, .2, .4 | Schmerz, Ausstrahlen, Taubheit, Schwindel | Plan-Regel (`regel`). Cleveland Clinic nennt laut Zusammenfassung keine Schmerzhinweise |
| abweichung | Handbreite (NASM breiter), Ellbogen (ACE nach außen, NASM 45 Grad, Cleveland und HK nah), Tiefe (Berührung gegen fast gegen 10 cm), Streckung oben (ACE ganz, NASM und HK nicht durchdrücken), Kopf | siehe oben; es gilt jeweils die vorsichtigere Angabe |
| Bild | Maße: Körperlinie oben 18,7 Grad zum Boden (Schulter 62 Einheiten über den Händen, Arm 62 Einheiten lang), unten waagerecht; Ellbogen oben 10 Grad gebeugt, unten 142 Grad; Hände fest am Boden unter der oberen Schulterstellung | Bildaussage, keine Quellenaussage. Die Quellen nennen keinen Körperwinkel und keinen Ellbogenwinkel |

Nicht belegt, weggelassen: Tempo (keine Sekundenangabe), Fehlbild Ellbogen weit außen (Seitenansicht zeigt es nicht), Fehlbild „zu wenig Tiefe“ (nur NASM; kein Sicherheitsbezug), Handgelenkstellung (ACE nennt sie nur bei der Medizinball-Variante). Schwach: alle vier Quellen nur als Zusammenfassung gelesen; Wortlaut-Zitate sind Angaben der Zusammenfassung; Fehlbild 2 nur durch ACE gedeckt; Cleveland Clinic ist ein Gesundheitsartikel, keine Fachanleitung.

## Kurzhantel Bankdrücken

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | ACE Exercise Library, Chest Press (acefitness.org/resources/everyone/exercise-library/19/chest-press/; Hanteln, Bank; Verband) | nur Zusammenfassung |
| 1 | NFPT (National Federation of Professional Trainers), „Flat Bench (Dumbbell)“ (nfpt.com/blog/flat-bench-dumbbell; Verband) | nur Zusammenfassung |
| 2 | NFPT, „How to Do a Dumbbell Bench Press“ (nfpt.com/?p=15716; Verband, nicht unabhängig von Idx 1) | nur Zusammenfassung |
| 3 | University of Sussex Sport, „Dumbbell Bench Press“ (sussex.ac.uk/sport/documents/dumbbell-bench-press.pdf; Hochschule) | nur Zusammenfassung |
| 4 | Human Kinetics, „How to perform a dumbbell bench press“ (Buchauszug, kein Verband; die Tabelle „Common Errors“ ist ein Bild und wurde nicht gelesen) | nur Zusammenfassung |
| 5 | NASM Exercise Library, Single-Arm Dumbbell Chest Press (nasm.org/resource-center/exercise-library/single-arm-dumbbell-chest-press; **Einarm-Variante**, nur für Ellbogenstellung und Strecken) | nur Zusammenfassung |

Nicht lesbar: die NASM-Seite „Two-Arm Dumbbell Chest Press“ (die Adresse leitete auf eine Blog-Übersicht, die Mobil-Adresse ist für Roboter gesperrt, `robots_disallowed`; nicht umgangen). Sie ersetzt keine Zweiarm-Quelle; Idx 5 gilt nur für die genannten Punkte.

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | Brust, Trizeps, vordere Schulter | [4] „pectoralis major, anterior deltoid, and triceps brachii“; [0] „Arms, chest, shoulders“ |
| punkt.1 | Kopf, Schultern, Gesäß auf der Bank; Schulterblätter nach hinten unten | [0] „Pull your shoulder blades down and back so they firmly contact the bench“, „Keep your head, shoulders, butt, and feet in contact“; [2] „do not let your butt come up off the bench“; [3] „head coming up off the bench“ als Fehler, „pushing hips up off the bench“ |
| punkt.2 | Füße flach, Gleichgewicht | [0] „feet flat on the floor“; [1] „Keep your feet flat on the floor to help balance your body“; [2] „Keep the feet planted on the floor“; [3] „Keeping your feet flat on the floor“; [4] „both feet on the floor“ |
| punkt.3 | Unterarme senkrecht, Hantel über dem Ellbogen, Handgelenk gerade | [1] „Keep your forearms straight up and down“; [3] „wrists locked, directly above the elbows“; [0] „Maintain a neutral wrist position“ (Zusammenfassung) |
| punkt.4 | Ellbogen schräg nach außen, weder zu eng noch zu weit | [0] „Keeping your elbows close to your sides emphasizes the triceps, while flaring them out emphasizes the pectorals“; [1] „elbows out to the side“; [5] „elbow too wide or too close to the body, compromising shoulder mechanics“; „approximately 45 degrees“ (Einarm-Variante). Die Gradzahl steht nur in `abweichung`; die Figur zeigt den Winkel nicht |
| punkt.5 | kein Hohlkreuz, Gesäß auf der Bank, Bauch an | [0] „avoid arching your lower back“; [1] „Do not excessively arch your back“; [2] „Keep a neutral spine, brace abdominal, glutes“; [3] „arching in the back“ als Fehler |
| ablauf.1 | Hinsetzen, Hanteln auf den Knien, zurücklehnen, Füße, Schulterblätter | [2] „sit at the end of the bench with the dumbbells on your knees“; [4] „Lean back into a supine position … dumbbells over your shoulders“; [3] „Sit down on a bench with the dumbbells resting on your thighs“ (die Quelle fährt mit „Kick the weights“ fort, das steht nicht im Text); [0] Schulterblätter |
| ablauf.2 | langsam, kontrolliert zur Brust, Hantel über Ellbogen; Einatmen | [0] „Inhale and slowly lower the dumbbells toward mid-chest“; [4] „While inhaling, lower the dumbbells“; [1] „You must stay in control at all times“; [3] „directly above the elbows“ |
| ablauf.3 | Hanteln auf Brusthöhe, nicht abfedern, Auflage bleibt | [0] „Gently touch the dumbbells to your chest without bouncing“; [3] „Lower until the dumbbells are in line with the chest“; [4] „aligned with your chest“; [1] 90 Grad, Schultern nicht abheben |
| ablauf.4 | gerade hoch, Arme fast gestreckt, nicht durchdrücken; Ausatmen | [4] „While exhaling, press the dumbbells straight up“; [0] „Exhale and press up to full elbow extension“; [2] „Do not completely lock the elbow just extend it so it is almost locked“; [1] „Do not lock out your elbows“ |
| tiefe | so weit, wie Schultern auf der Bank bleiben; Orientierung Brusthöhe, kurz davor oder sanft berühren | [1] „do not overextend your shoulders and raise them off the bench“; [2] „about one inch before touching the chest“; [0] sanfte Berührung; [3], [4] Brusthöhe |
| fehler.1 | Gesäß hebt ab | [2] „do not let your butt come up off the bench“; [3] „pushing hips up off the bench“, „arching in the back“; [0], [1] Hohlkreuz vermeiden. Die Figur zeigt eine Brücke (Gesäß 13 Einheiten über der Bank) |
| fehler.2 | Schultern und Kopf heben ab | [2] „Shrugging the shoulders“; [3] „Head lifting off the bench“; [0] Kopf und Schultern bleiben in Kontakt (Abnahme X3a B-3: das Zitat „raise them off the bench“ steht nicht auf [1], sondern auf der NFPT-Schrägbankseite) |
| fehler.3 | zu tief abgesenkt | **Schwach**: Brusthöhe als Ziel tragen [2] „about one inch before touching the chest“, „roughly where your nipples are“, [3], [4] und [5]; ein Text, der „zu tief“ als Fehler nennt, liegt nur indirekt vor. [1] sagt zur Tiefe nur „elbows at 90 degrees“ und „Do not overextend your shoulders when pressing the dumbbells up“ (Hochdrücken) und trägt die Aussage nicht (Abnahme X3a B-3). Beleg: [2], [3], [4], [5] |
| abbruch.3 | Technikverlust | [0], [3]: Hohlkreuz, Gesäß hebt ab, Kopf hebt ab, ungleiche Arme, Beine schlagen; das Abbrechen daraus ist Plan-Regel |
| abbruch.note | Sicherung greift am Handgelenk, nicht am Ellbogen; Schulter- oder Nackenprobleme | [0] „hands near your wrists, but not touching the wrists unless needed“; [4] „Spotting at the elbows is incorrect“; [2] „Clients with any shoulder or neck issues should avoid the bench press“ (Abnahme X3a B-2: der Text lautet jetzt „lass die Übung weg, bis eine Fachperson sie freigibt“; die vorsichtigere Angabe gilt) |
| abbruch.1, .2, .4 | Schmerz, Ausstrahlen, Taubheit, Schwindel | Plan-Regel (`regel`) |
| Bild | Maße: Beine Schienbein 8 Grad, Knie 96 Grad; Bankhöhe 39,6 Einheiten; Oberarm unten 60 Grad (30 Grad unter der Waagerechten, zu den Füßen), Unterarm immer senkrecht; Ellbogen unten 120 Grad (Projektion, nicht 90 Grad); Oberarm waagerecht auf 0,66 verkürzt (Pose-Parameter `uk`, Abspreizung der Ellbogen); Hantel unten 17,7 Einheiten fußwärts der Schulter (Brustwarzenhöhe, [2] „roughly where your nipples are“), vorher 26,8 (Abnahme X3a B-1, P-1) | Bildaussage. Die Seitenansicht zeichnet den Oberarm verkürzt, weil die Ellbogen schräg nach außen zeigen; die Bildunterschrift sagt das. Der Ellbogenwinkel der Figur ist nicht der Winkel aus [1] (90 Grad). Kein Ellbogenwert in der Anzeige |
| abweichung | Ellbogen (NASM 45 Grad, NFPT knapp unter 90, ACE), Tiefe (ACE Berührung, NFPT 2,5 cm davor, Sussex/HK Brusthöhe), Streckung oben, Tempo (beide NFPT-Seiten: 2 bis 3 Sekunden, nicht übernommen), Start (ACE Augenhöhe oder knapp darunter, HK über den Schultern, Sussex über der Brustmitte), verkürzter Oberarm im Bild | siehe oben |

Nicht belegt, weggelassen: Griffart (ACE „palms facing forward“, HK „pronated“; die Figur zeigt kein Handgelenk), Sekundenangabe, Gewichtsangaben, Fehlbilder Handgelenk, Ellbogen weit außen, ungleiche Arme (Seitenansicht). Schwach: alle sechs Quellen nur als Zusammenfassung gelesen; zwei Quellen vom selben Verband; Idx 5 ist eine Einarm-Variante; Fehlbild 3 nur indirekt gedeckt.

## Kurzhantel Schrägbankdrücken

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | ACE Exercise Library, Incline Chest Press (acefitness.org/resources/everyone/exercise-library/25/incline-chest-press/; Verband) | nur Zusammenfassung |
| 1 | NASM Exercise Library, Two-Arm Incline Dumbbell Chest Press (nasm.org/resource-center/exercise-library/two-arm-incline-dumbbell-chest-press; Verband) | nur Zusammenfassung |
| 2 | NFPT, „How To Do Incline Bench Presses with Dumbbells“ (nfpt.com/how-to-do-incline-bench-presses-with-dumbbells/; Verband) | nur Zusammenfassung |

Zusätzlich gelesen, nicht als Quelle geführt: Catalyst Athletics (Übungsseite, keine Fachorganisation; Unterarme etwa senkrecht, Oberarme etwa 45 Grad vom Körper) und NASM Single-Arm Incline (Einarm-Variante; 45 Grad Lehne, Ellbogen etwa 45 Grad, Hantel auf Brusthöhe). Beide bestätigen die Punkte, sind aber nicht im Datensatz.

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | obere Brust; Schultern und Trizeps helfen | [1] „45 degrees … optimal for the upper chest“ (FAQ laut Zusammenfassung); [2] primär Brust, sekundär Schultern und Trizeps |
| punkt.1 | Rücken, Schultern, Kopf an der Lehne, Gesäß auf dem Sitz; Schulterblätter | [0] „Your head, shoulders, butt and feet should make contact with the bench and floor/riser“; [0] „Pull your shoulder blades down and back“; [2] „squeeze your shoulder blades together“; [1] „retract your shoulder blades“, „back firmly against the backrest“ |
| punkt.2 | Füße flach | [0] „feet flat on the floor or on a raised platform“; [1] „flat on the floor“; [2] „Keep your feet flat on the floor to help balance your body“ |
| punkt.3 | Ellbogen unter den Handgelenken, Handgelenk gerade | [0] „Keep your elbows under your wrists“, „Keep your wrists neutral“; [2] „Keep your elbows straight up and down“ |
| punkt.4 | Ellbogen schräg nach außen, nicht zu eng, nicht zu weit | [1] „Elbows flared too wide or tucked too close, affecting shoulder mechanics“; [2] „elbows out to the side“; [0] nah am Körper betont Trizeps, weit außen die Brust. Die Gradzahl (NASM 45 Grad) steht nur in `abweichung` |
| punkt.5 | kein Hohlkreuz, Gesäß bleibt, Bauch an | [0] „Avoid arching your lower back“; [1] „Brace your core … neutral spine“; [2] „Do not excessively arch your back or raise your hips off the bench“ |
| ablauf.1 | Lehne etwa 45 Grad, Quellen 30 bis 60; mit den Hanteln in den Händen hinsetzen und zurücklehnen, Füße, Rücken, Schultern, Kopf an der Lehne, Schulterblätter; dann hochdrücken, bis die Arme fast gestreckt sind | [0] „incline bench angled between 45 and 60 degrees“, „Once in position, press …“; [1] „Set an adjustable bench to 45 degrees“, Rücken fest an der Lehne, Füße flach; [2] „30-45 degree angle“, Füße flach, Arme zur Decke. Das Hinsetzen mit den Hanteln auf den Oberschenkeln steht in keiner der drei Schrägbank-Seiten (NFPT und ACE am 13.11. erneut abgerufen) und ist weggelassen (Abnahme X3a S-1). NFPT „carefully lay on an incline bench with your arms extended“ ist bewusst nicht übernommen (Abweichung genannt) |
| ablauf.2 | langsam, kontrolliert zur oberen Brust, Ellbogen unter den Handgelenken, schräg außen; Einatmen | [0] „Inhale and slowly lower the dumbbells together toward your upper chest“, „Keep your elbows under your wrists“; [1] „Lower … with control to chest level“; [2] „You must stay in control at all times“ |
| ablauf.3 | Hanteln kurz über der Brust, nicht abfedern, Auflage bleibt | [0] „Touch your chest lightly without bouncing“; [1] „Stop just short of touching your chest“ |
| ablauf.4 | gerade hoch, fast gestreckt, nicht durchdrücken; Ausatmen | [0] „Exhale and press the dumbbells back up to full elbow extension“; [1] „extending your arms without locking out your elbows“; [2] „Press the dumbbells straight up“ |
| tiefe | so weit, wie die Schultern an der Lehne bleiben; kurz über der oberen Brust; kurz davor oder sanft berühren | [2] Schultern nicht überstrecken und abheben, „stay in control“; [0] sanfte Berührung; [1] „Stop just short of touching your chest“ |
| fehler.1 | Hohlkreuz, Rücken löst sich; nach NFPT kann das den Rücken verletzen | [2] „Arching the back“, „can result in serious injury to your back“; [0] „Avoid arching your lower back“. Figur: Wirbelsäule gekrümmt (Krümmung 40 Grad), Gesäß und Schultern bleiben ungefähr |
| fehler.2 | Gesäß hebt ab | [2] „raising the hips off the bench“; [0] „butt … contact“. Figur: Gesäß 13 Einheiten über dem Sitz |
| fehler.3 | Schultern heben ab; nach NFPT kann das die Schultern verletzen | [2] „Overextending the shoulders when pressing up, and raising them off the bench“, „can result in serious injury to your shoulders“; [0] Schultern in Kontakt |
| abbruch.3 | Technikverlust | [0], [2]: Hohlkreuz, Gesäß oder Schultern heben ab; das Abbrechen daraus ist Plan-Regel |
| abbruch.note | Sicherung nahe den Handgelenken | [0] „hands near, but not touching, your wrists unless needed“ |
| abbruch.1, .2, .4 | Schmerz, Ausstrahlen, Taubheit, Schwindel | Plan-Regel (`regel`) |
| Neigung (Regel „kein Gradmaß ohne Quelle“) | Figur 45 Grad | [0] 45 bis 60, [1] 45 (steiler: vordere Schulter; unter 30 Grad kaum obere Brust), [2] 30 bis 45. Der gemeinsame Wert aller drei Quellen ist 45 Grad. Im Text stehen „30 und 60 Grad“ (Spanne der Quellen) und 45 Grad; `abweichung` nennt alle Bereiche |
| Bild | Maße: Unterarm immer senkrecht; Oberarm unten 45 Grad aus der Senkrechten (Ellbogen 135 Grad Beugung als Projektion), Oberarm waagerecht auf 0,68 verkürzt (Pose-Parameter `uk`); Hanteln unten 4 Einheiten fußwärts der Schulter (vorher 8), Ellbogen 26 statt 30 Einheiten fußwärts (53 statt 61 Prozent des Wegs Schulter–Hüfte), Hantel etwa 6 Einheiten über der Brustoberfläche (Abnahme X3a S-2, P-1); Bank: Sitz 39,6 Einheiten hoch, Lehne 90 Einheiten lang | Bildaussage, keine Quellenaussage; die Arme liegen neben der Bank und sind vor ihr gezeichnet |

Nicht belegt, weggelassen: Griff (ACE „closed, palms-forward grip“, die Figur zeigt kein Handgelenk), Tempo in Sekunden (nur NFPT: 2 bis 3 Sekunden), Gewicht, Fehlbilder Handgelenk, Ellbogen weit außen, ungleiche Arme (Seitenansicht), Fehlbild „Lehne zu steil“ (ACE nennt 45 bis 60 Grad, NASM warnt ab über 45 Grad; Widerspruch, deshalb kein Fehlbild). Schwach: alle drei Quellen nur als Zusammenfassung gelesen; Neigung widersprüchlich (siehe oben); der Satz „Das gehört zu den Folgen“ ist nur durch NFPT gedeckt und steht im Text als „Nach NFPT“.

# Paket X3b (Frontansicht, sitzender Sitz, Stehen)

Abruf am 14.11.2026 mit dem Abruf-Werkzeug. Das Werkzeug liefert Zitate wörtlich (je unter 125 Zeichen) und fasst den Rest zusammen; „Wortlaut“ heißt hier: das Zitat stammt wörtlich aus dem Werkzeug, die Seite selbst habe ich nicht im Ganzen gesehen. Gesperrte oder nicht freigegebene Adressen wurden nicht umgangen (siehe „Nicht lesbar“).

## Kurzhantel Schulterdrücken

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | ACE Exercise Library, „Seated Overhead Press“ (acefitness.org/resources/everyone/exercise-library/45/seated-overhead-press/; Hanteln und Bank; Verband). Nicht die Seite „Seated Shoulder Press“ (Nr. 186, das ist die Maschine) | Zitate wörtlich, Rest Zusammenfassung |
| 1 | NFPT, „How to do Shoulder Presses with Dumbbells“ (nfpt.com/blog/how-to-do-shoulder-presses-with-dumbbells; Verband; sitzend auf einem „utility chair“ mit Rückenstütze) | Zitate wörtlich, Rest Zusammenfassung |
| 2 | NFPT, „Vertical Push: Fundamental Technique, Variations, Cueing, and Modifications“ (nfpt.com/vertical-push-fundamental-technique/; Verband, nicht unabhängig von Idx 1; allgemeiner Fachartikel zum Drücken über Kopf) | Zitate wörtlich, Rest Zusammenfassung |

Zusätzlich gelesen, nicht als Quelle geführt: ACE „Seated Shoulder Press“ (Nr. 186, Maschine; Rücken fest an der Lehne, Handgriffe auf Schulterhöhe, „Elbows in the 4 and 8 o'clock position“). Nicht lesbar: Die NASM-Seite zum sitzenden Kurzhantel-Schulterdrücken ließ sich nicht abrufen (die geratene Adresse wurde vom Abruf-Werkzeug nicht freigegeben, die Suche lieferte keine NASM-Seite zur Übung); es gibt daher keine NASM-Quelle.

**Sitzend oder stehend (X3b-E4):** [0] „sit with your back against a back rest so that your head, shoulders and butt make contact with the bench“ und [1] „Grab a dumbbell in each hand and carefully sit in a utility chair“, „Keep your back flat against the back support“ beschreiben beide die sitzende Ausführung, [0] eine Fachorganisation. Deshalb sitzend, mit Lehne. [2] nennt zusätzlich „sitting in a chair will spread the forces into the back pad and seat, thus adding support to help stabilize the body“.

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | Schultern; Trizeps hilft | Muskelangaben liegen außerhalb der Belegpflicht (Katalog); [1] „use the shoulders to press so the triceps don't do most of the work“ (Zusammenfassung) |
| punkt.1 | Kopf, Schultern, Gesäß an der Lehne, kein Hohlkreuz; von vorn nicht sichtbar | [0] „head, shoulders and butt make contact with the bench“, „without any arching in your low back“; [1] „Keep your back flat against the back support“, „Do not excessively arch your back“. Der Satz „von vorn siehst du das nicht“ ist Bildaussage (X3b-E6) |
| punkt.2 | Schulterblätter hinten unten, Schultern nicht zu den Ohren, Nacken lang | [0] „Retract and depress your scapulae (pull down and back)“, „hold this scapulae position throughout the exercise“; [2] „Maintain a long neck- don't let the shoulders elevate“, „the upper traps shrug or the shoulders internally rotate or roll forward“ |
| punkt.3 | Ellbogen etwas nach vorn, nicht ganz zur Seite | [0] „keep your elbows pointed in front of you“; [2] „the elbows should be pointed somewhere between the frontal plane and the sagittal plane“, „The scapular plane, or around 30 degrees of abduction, is encouraged by literature“. Die Gradzahl steht nur in `abweichung` (Bild 30 Grad) |
| punkt.4 | Unterarme senkrecht, Handflächen nach vorn, Handgelenke über den Ellbogen und gerade | [0] „closed, pronated grip (palms facing forward and thumbs wrapped around the handles)“, „wrists in a neutral position“; [1] „Your palms should be facing forward and forearms straight up and down“; [2] „position the wrist over the elbow for maximum stability“, „Ensure that the wrists do not move medially towards one another in the frontal plane“ |
| punkt.5 | Füße flach am Boden | [0] „Place your feet firmly on the floor“; [1] „Keep your feet flat on the floor to help balance your body“ |
| ablauf.1 | Hinsetzen, Rücken an die Lehne, Füße flach, Hanteln anheben bis Ellbogen auf Schulterhöhe, Unterarme senkrecht, Handflächen nach vorn | [1] „lower the dumbbells down until your elbows are level with your shoulders (no lower)“ (trägt die Höhe; ACE „to your shoulder level“ weicht ab, siehe abweichung, SD-1); [1] „Grab a dumbbell in each hand and carefully sit in a utility chair“; [0] „Place your feet firmly on the floor“, „raise the dumbbells to shoulder level“ (Zusammenfassung); Handflächen siehe punkt.4 |
| ablauf.2 | gleichzeitig gerade nach oben, Arme fast gestreckt, kein Hohlkreuz; Ausatmen | [0] „press the dumbbells overhead in unison until your elbows are fully extended without any arching in your low back“; [1] „Press the dumbbells straight up over head with your arms extended“, „Do not overextend your shoulders“ (warnt vor dem Überstrecken der Schultern, nicht der Ellbogen). Unterschied: [0] Ellbogen ganz gestreckt, [1] Arme gestreckt; „fast gestreckt“ ist die Darstellung (Abnahme X3b, SD-2); „Ellbogen nicht durchdrücken“ steht in keiner Quelle und ist gestrichen. Ausatmen: [0] nur Zusammenfassung („Exhale while pressing“) |
| ablauf.3 | oben: Arme fast gestreckt, Schultern unten, Rücken an der Lehne | [0], [1] wie ablauf.2; Schultern unten: [0] „hold this scapulae position throughout the exercise“ |
| ablauf.4 | langsam und kontrolliert absenken bis Ellbogen auf Schulterhöhe, nicht fallen lassen; Einatmen | [0] „lower the dumbbells in a controlled manner by flexing (bending) your elbows while maintaining a rigid torso“, „Avoid simply yielding to gravity“, „consciously try to contract your lats and pull the dumbbells down towards you“; [1] „until your elbows are level with your shoulders (no lower)“. Einatmen: [0] nur Zusammenfassung („Inhale while lowering“). Das „zieh sie bewusst zu dir herunter“ ist die Fassung des Lat-Hinweises in einfachen Worten |
| tiefe | Ellbogen bis Schulterhöhe, nicht tiefer | [1] „Do not lower the dumbbells any lower than when your elbows are level with your shoulders (no lower)“ (nur NFPT; ACE nennt das Absenken ohne Maß: „back down to shoulder level“ ist nur Zusammenfassung) |
| fehler.1 | Schultern zu den Ohren | [2] „the upper traps shrug“, „Maintain a long neck- don't let the shoulders elevate“; die Bewertung „ist ein häufiger Fehler“ [2] („most common issues“ steht dort für Hohlkreuz und Rundrücken; Schulterzucken steht in der Fehlerliste). Nur eine Quelle |
| fehler.2 | Handgelenke kippen nach innen | [2] „Ensure that the wrists do not move medially towards one another in the frontal plane“, Fehlerliste „forearms rotating medially“ (Zusammenfassung). Nur eine Quelle |
| fehler.3 | zu tief abgesenkt | [1] „Do not lower the dumbbells any lower than when your elbows are level with your shoulders (no lower)“. Nur eine Quelle (NFPT) |
| abbruch.3 | Technikverlust: Hohlkreuz, Schultern zu den Ohren, Handgelenke nach innen | [0], [1], [2]: Fehlerlisten (siehe oben); das Abbrechen daraus ist Plan-Regel |
| abbruch.1, .2, .4 | Schmerz, Ausstrahlen, Taubheit, Schwindel | Plan-Regel (`regel`) |
| Bild | Sitz mit Lehne (Sitzfläche 39,6 Einheiten hoch, wie bei der Bank), Schienbeine senkrecht, Oberschenkel zum Betrachter; Schultern 36, Hüften 18 Einheiten auseinander (Schemamaße ohne Quelle); unten Ellbogen auf Schulterhöhe und Unterarme senkrecht (Ellbogen 90 Grad), oben Ellbogen 8 Grad gebeugt; Ebene der Hebung 30 Grad; Handflächen nach vorn | Bildaussage. „fast gestreckt“: Bild 8 Grad. Quellen nennen keine Gradzahl außer den 30 Grad der Schulterblattebene |

Nicht belegt, weggelassen: Tempo in Sekunden (NFPT: 2 bis 3 Sekunden fürs Absenken, nicht übernommen), Gewicht, Hanteln „etwa zwei Zoll auseinander“ (NFPT, Wortlaut unklar), gedrehter Griff (NFPT erwähnt ihn laut Zusammenfassung bei Schulterproblemen), Sicherung („Spotting is important“, ACE; nicht aufgenommen, weil die Darstellung keine zweite Person zeigt), Fehlbild „ein Arm drückt voraus“ (keine Quelle). Schwach: Zwei der drei Quellen stammen vom selben Verband; ACE nennt die Tiefe nur in der Zusammenfassung; alle drei Fehlbilder tragen je nur eine Quelle; Atemangaben nur als Zusammenfassung; Sitzfläche, Lehne, Schulter- und Hüftbreite sind Schemawerte.

## Arnold Press

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | ACE, Expertenartikel „Fast and Efficient Upper-body Training“ (acefitness.org/resources/pros/expert-articles/6467/…; Verband; Abschnitt „Arnold Press“, drei Sätze, keine Haltung genannt) | Zitate wörtlich, Rest Zusammenfassung |
| 1 | WebMD, „How to do dumbbell Arnold press“ (webmd.com/fitness-exercise/how-to-do-dumbbell-arnold-press; **kein Verband**, Gesundheitsportal, „Medically Reviewed by … MD“; stehend, sitzende Variante als Fortschritt) | Zitate wörtlich, Rest Zusammenfassung |
| 2 | Healthline, „Arnold press“ (healthline.com/health/arnold-press; **kein Verband**, „Medically reviewed by … CSCS“; Bank mit Rückenstütze oder stehend) | Zitate wörtlich, Rest Zusammenfassung |
| 3 | The Gym Group, „How to do an Arnold press“ (thegymgroup.com/exercises/…; **kein Verband**, Fitnessstudio-Kette; Bank mit steilster Neigung, sitzende Wahl) | Zitate wörtlich, Rest Zusammenfassung |
| 4 | NFPT, „Vertical Push: Fundamental Technique, Variations, Cueing, and Modifications“ (Verband; allgemein zum Drücken über Kopf, nicht zum Arnold Press; nur für Fehlbild Schultern und Abbruch) | Zitate wörtlich, Rest Zusammenfassung |

Nicht lesbar: keine NASM-, NSCA- oder Human-Kinetics-Seite zum Arnold Press gefunden (die Suche lieferte nur Fitness-Blogs, Studios und Medien). Die geratene NASM-Adresse wurde vom Abruf-Werkzeug nicht freigegeben. Der ACE-Artikel ist die einzige Fachorganisation mit Aussage zum Arnold Press; NFPT [4] trägt nur das allgemeine Drücken. Das reicht für den Plan (zwei Quellen, eine Fachorganisation), ist aber dünn.

**Sitzend oder stehend (X3b-E4):** Sitzend beschreiben [2] („Sit on a bench with back support or stand with your feet about shoulder-width apart“, Anfänger sitzend) und [3] („You can switch up the exercise by performing it seated“, Bank steilste Stellung); [1] beschreibt das Stehen („stand with your legs shoulder-width apart“) und nennt Sitzen als Variante; [0] nennt keine Haltung. Für Sitzen gibt es also keine zwei Quellen mit einer Fachorganisation; deshalb stehend, das Sitzen als `variante` (Beleg [1], [2], [3]).

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | Drehung von zu dir nach vorn beim Drücken; Schultern, Trizeps hilft | [0] „Rotate the arms outward and press the dumbbells overhead, ending with the palms facing away from the body.“; Muskelangaben außerhalb der Belegpflicht (Katalog) |
| punkt.1 | Start Schulterhöhe, Ellbogen vorn gebeugt, Handflächen zu dir | [0] „bend the elbows and bring the weights up level with the shoulders“, „the palms facing toward the body (as if it were the top of a biceps curl)“; [1] „Raise the dumbbells to shoulder height with your palms facing your body“; [2] „keeping your palms facing your chest and elbows bent in front of you“ |
| punkt.2 | Drehung über den ganzen Weg, nicht ruckartig | [0] „Rotate the arms outward and press“; [1] „Slowly push the dumbbells above your head while rotating your wrists 180 degrees“; [2] „gradually rotating your wrists“, „Avoid jerking the weights or moving too quickly through the rotation“ |
| punkt.3 | oben Handflächen nach vorn, Arme fast gestreckt, leichte Beugung | [0] „ending with the palms facing away from the body“; [1] „until your arms are almost fully extended“; [2] „Keep a slight bend at the top to reduce strain on your joints“ (und „fully extended overhead“; vorsichtigere Angabe gilt) |
| punkt.4 | aufrecht, Rücken gerade, Bauch an; von vorn nicht sichtbar | [1] „Keep your back straight“; [2] „brace your core to support your spine and keep an upright posture“ (Zusammenfassung). „Von vorn siehst du das nicht“ ist Bildaussage (X3b-E6) |
| punkt.5 | Füße schulterbreit, Knie leicht gebeugt | [1] „bend your knees slightly“ (trägt die Knie; die Figur zeigt gestreckte Beine, Schema, AP-1); [1] „stand with your legs shoulder-width apart“; [2] „stand with your feet about shoulder-width apart“ |
| ablauf.1 | Schulterbreit hinstellen, Hanteln auf Schulterhöhe, Ellbogen vorn gebeugt, Handflächen zu dir | wie punkt.1 und punkt.5; [3] „raising the weights to shoulder height with palms facing you“ (Zusammenfassung) |
| ablauf.2 | hochdrücken und nach außen drehen bis Handflächen nach vorn; nicht zu schnell; Ausatmen | [0], [1], [2] wie punkt.2; [3] „DO exhale as you lift the weight up“ (nur diese Seite nennt die Atmung; Atmung beim Absenken in keiner Quelle, deshalb keine Einatmen-Zeile) |
| ablauf.3 | oben fast gestreckt, leichte Beugung, Handflächen nach vorn | [1], [2] wie punkt.3 |
| ablauf.4 | langsam auf Schulterhöhe zurück, Handflächen drehen zu dir | [0] „Repeat the movement in reverse to return to the starting position“, „ending with the palms facing the body at shoulder level“; [1] „Slowly bring the dumbbells back down to the starting position while twisting your wrists until your palms face you again“; [2] „Slowly reverse the movement. Lower the dumbbells back to shoulder level“ |
| tiefe | nur bis auf Schulterhöhe zurück | [0] „ending with the palms facing the body at shoulder level“; [2] „back to shoulder level“; [3] „returning your arms and the dumbbells to their original position at shoulder level“ |
| variante | sitzend auf einer Bank mit Rückenlehne; Einsteiger sitzend beginnen (eine Quelle) | [2] „Sit on a bench with back support“, Einsteiger sitzend (AP-H1); [3] „not for the beginner weightlifter“ (nur Hinweis, nicht übernommen); [1] sitzende Variante hält den Rücken gestützt und hilft gegen Hohlkreuz (Zusammenfassung); [3] sitzende Ausführung, „keep your posture straight“ |
| fehler.1 | Schultern zu den Ohren | [4] „the upper traps shrug“, „Maintain a long neck- don't let the shoulders elevate“. Allgemein zum Drücken über Kopf; nicht zum Arnold Press. **Schwach** |
| fehler.2 | Drehung unfertig | [0] „ending with the palms facing away from the body“; [1], [2] Drehung bis Handflächen weg vom Körper. Als Fehler benennt es keine Quelle; Ableitung aus der Endstellung. **Schwach** |
| fehler.3 | Start zu tief | [0] „level with the shoulders“; [1] „shoulder height“; [2] „at shoulder level“. Als Fehler benennt es keine Quelle; Ableitung aus der Startstellung. **Schwach** |
| abbruch.3 | Technikverlust: Schultern zu den Ohren, ruckartiges Drehen, unfertige Drehung | [2] „Avoid jerking the weights or moving too quickly through the rotation, which places unnecessary stress on your rotator cuff“; [4] Schulterzucken; das Abbrechen daraus ist Plan-Regel |
| abbruch.1, .2, .4 | Schmerz, Ausstrahlen, Taubheit, Schwindel | Plan-Regel (`regel`). [1] „sharp pain means stop“ (Zusammenfassung); [2] „consult a professional“ bei eingeschränkter Schulterbeweglichkeit |
| Bild | Stehen: Beine gestreckt, Füße schulterbreit (Schemamaß 36 Einheiten Fußabstand), Knie nicht gebeugt (WebMD nennt leicht gebeugte Knie, nicht übernommen); Start: Oberarm 62 Grad aus der Senkrechten, nach vorn, Unterarm 30 Grad nach hinten gekippt, Ellbogenbeugung 147 Grad, Hand auf Höhe der Schulter; Mitte: Hantel von der Stirnseite (Drehung 90 Grad); Ende wie Schulterdrücken (Ellbogen 8 Grad) | Bildaussage. Die Drehung läuft linear über den ganzen Weg von 180 über 90 bis 0 Grad (WebMD nennt 180 Grad, keine Quelle nennt den Verlauf) |

Ausnahme nach X3c2-E10 (`belegOhneOrg`, seit 15.11.): `punkt.4` (aufrecht stehen), `punkt.5` (Füße schulterbreit) und `ablauf.3` (Oben) tragen nur WebMD und Healthline, keine Fachorganisation; `abweichung` nennt das. Dazu stehen einzelne Teilaussagen anderer Punkte nur in Quellen ohne Fachorganisation (nicht unter der Regel, weil der Schlüssel sonst ACE oder NFPT trägt; `abweichung` nennt sie seit der Abnahme X3c-2): schulterbreit hinstellen (`ablauf.1`, [1], [2]), nicht ruckartig drehen (`punkt.2`, [2]), nicht zu schnell durch die Drehung gehen (`ablauf.2`, [1], [2]; seit BF-E6, 15.11.2026, in `abweichung` genannt, Schritt 2), fast gestreckt mit leichter Beugung (`punkt.3`, [1], [2]), Hanteln langsam senken (`ablauf.4`, [1], [2]) und Ausatmen beim Hochdrücken (`ablauf.2`, nur [3]).

Nicht belegt, weggelassen: Tempo in Sekunden, Wiederholungen („8 bis 12“), Gewicht, Fehlbild „Hohlkreuz“ und „Ellbogen vorn“ (von vorn nicht sichtbar, nur im Text), Pause oben (WebMD „Avoid pausing at the top“ widerspricht Healthline „maintain muscle tension“, nicht übernommen). Schwach: nur eine Fachorganisation mit Arnold-Press-Text (ACE, drei Sätze); WebMD, Healthline und The Gym Group sind keine Verbände; alle drei Fehlbilder sind abgeleitet oder aus einer allgemeinen Quelle; Atmung nur durch The Gym Group.

# Paket X3c-1 (Maschinen, Seitenansicht)

Abruf am 14.11.2026 mit dem Abruf-Werkzeug (WebFetch). Das Werkzeug fasst die Seite zusammen und liefert Zitate wörtlich; „Wortlaut“ heißt: das Zitat stammt wörtlich aus dem Werkzeug, die Seite selbst habe ich nicht im Ganzen gesehen. Keine Sperre, nichts umgangen.

## Brustmaschine eng

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | ACE Exercise Library, „Seated Close-Grip Chest Press“ (acefitness.org/resources/everyone/exercise-library/189/seated-close-grip-chest-press/; Gerät „Weight Machines / Selectorized“; Kategorie Arm Exercises, Ziel „Arms, Chest“; Verband) | lesbar, Wortlaut der Schritte bekommen |
| 1 | ACE Exercise Library, „Seated Chest Press“ (acefitness.org/resources/everyone/exercise-library/188/seated-chest-press/; Verband; gleiche Schritte wie Idx 0) | lesbar, Wortlaut bekommen |
| 2 | NASM Exercise Library, „Chest Press Machine“ (nasm.org/resource-center/exercise-library/chest-press-machine; Verband) | lesbar, Wortlaut bekommen |
| 3 | Hill Physicians HealthHub, Inhalt „The Wellness Network“, „Powered by WebMD Ignite“: „Your Exercise Routine: Seated Chest Press“ (healthlibrary.hillphysicians.com/wellness/fitness/your-exercise-routine-seated-chest-press; **keine Fachorganisation**) | lesbar, Wortlaut bekommen |

Zusätzlich gelesen, nicht als Quelle geführt: Munson Healthcare „Weight Machine Guide“ (PDF, Überschrift „Cybex Weight Machine Manual“, Herausgeber auf der Seite nicht genannt): „Adjust seat height so the handles are aligned at mid chest.“ und „Push forward until your arms are straight.“ Hersteller, deshalb nicht verwendet.

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | Trainiert Brust und Arme | [0] „Target Body Part: Arms, Chest“ |
| punkt.1 | Rücken fest am Polster; Schulterblätter bleiben am Polster; unteren Rücken nicht hineindrücken | [0] „Sit with your back firmly supported against the backrest.“; [0] „Stiffen ("brace") your abdominal muscles to stabilize your spine, but do not press your low back into the backrest.“; [0], [1] Schulterblätter sollen „continue to make contact with the backrest“; [2] „Sit on the chest press machine with your back firmly against the backrest“ |
| punkt.2 | Griffe auf Höhe der Brustmitte, etwa Brustwarzenhöhe | [1] „level with your mid-chest (around nipple level)“; [0] „level with your mid-chest“; [2] „your seat adjusted so the handles align with mid-chest height“ |
| punkt.3 | Schulterblätter zurück und nach unten; Kopf in einer Linie mit der Wirbelsäule | [0], [1] „Depress and retract your scapulae (pull shoulders back and down)“; [2] „position your shoulders back and down“; [0], [1] „head aligned with your spine“; [3] „you're not moving your head forward“ |
| punkt.4 | Füße flach auf dem Boden oder den Fußstützen, stabil | [0] „Position your feet firmly on the floor or on the foot rests to stabilize your body.“; [1] ebenso; [2] „Position your feet on the floor for stability.“ |
| ablauf.1 | Sitzhöhe so, dass die Griffe auf Brustmitte liegen; Rücken fest ans Polster; Füße flach | [0], [1], [2] wie punkt.2, punkt.1, punkt.4 |
| ablauf.2 | voller Griff, Daumen um den Griff; Handgelenke gerade; Schulterblätter zurück und unten; Bauch an; Ellbogen seitlich am Körper | [0] „Grasp the handles firmly with a full grip (thumbs clasped around the handles)“; [0] „maintain a neutral wrist position (i.e., wrists in line with your forearms)“; [0] „bring your elbwos down to the sides of your body“ (sic); [3] „maintaining a straight wrist position“; [2] „Engage your core and position your shoulders back and down“ |
| ablauf.3 | langsam nach vorn drücken, bis die Arme gestreckt sind; Handgelenke gerade; Schulterblätter am Polster; Ausatmen | [0] „Gently exhale and slowly perform a pressing movement, extending your elbows in front“; [0] „Your shoulder blades should continue to make contact with the backrest“; [2] „Press the handles forward in a controlled manner“; [3] „pushing the arms forward until the arms are straight without locking the elbows“ |
| ablauf.4 | Ellbogen langsam beugen, Griffe zurück zum Start; oben nicht durchgedrückt | [0] „allow your elbows to flex (bend) in a slow, controlled manner while returning the bar back towards the starting position“; [0] „fully extended, but not locked“; [2] „Return the handles to the starting position with control“; [3] „then bringing the arms back to a bent arm position“ |
| tiefe | gestreckt, nicht durchgedrückt; Griffe nur zurück bis auf Höhe der Vorderseite der Brust, nicht weiter; Arme dabei nicht ganz beugen | [0], [1] „Continue pressing until your elbows are fully extended, but not locked“; [0], [1] „the handles are positioned no deeper than chest level (level with the front of your chest)“; [2] „Stop just short of full arm flexion to maintain continuous muscular tension“; [3] Arme gestreckt, ohne die Ellbogen zu sperren (Nachprüfung 14.11.: Grenze zuvor falsch als „Schulterblätter am Polster“ belegt, BM-1) |
| einst | Sitzhöhe so, dass die Griffe auf Brustmitte liegen; Rücken am Polster; Füße flach; Griffe am Start nicht hinter der Vorderseite der Brust | [1], [0], [2] wie punkt.2, punkt.1, punkt.4; [0], [1] „the handles are positioned no deeper than chest level (level with the front of your chest)“ |
| fehler.1 | Schultern rollen nach vorn, Schulterblätter lösen sich vom Polster; macht die Muskeln instabil, die die Schulterblätter am Brustkorb halten | [1] „Pressing so far that the shoulder blades round themselves forward and move off the backrest“, „promotes instability within the muscles that hold the shoulder blades to the ribcage“; [0] „not round themselves forward“. Figur: Rundung der Wirbelsäule 24 Grad, Schulter 10 Einheiten vor dem Polster |
| fehler.2 | Hohlkreuz | [0], [1] „avoid arching your low back“ / „Maintain the natural arch in your low back and avoid arching your back throughout the exercise“. Figur: Lendenbereich 4 Einheiten vor der Polsterlinie, Schulter am Polster |
| fehler.3 | Kopf geht nach vorn | [3] „you're not moving your head forward in an attempt to push the weights forward“; [1] „head aligned with your spine“. Das Bild neigt den Kopf, die Quelle sagt „nach vorn bewegen“ (steht in `abweichung`) |
| abbruch.3 | Technikverlust | [0], [1], [3]: Schulterblätter heben ab, Kopf nach vorn; [2] „Using excessive weight that compromises form“ (Schwung); das Abbrechen daraus ist Plan-Regel |
| abbruch.1, .2, .4 | Schmerz, Ausstrahlen, Taubheit, Schwindel | Plan-Regel (`regel`) |
| „eng“ (X3c-E7) | Keine Aussage zur Griffbreite oder zur Wirkung | [0] heißt „Close-Grip“, beschreibt aber keine Griffbreite. Keine der vier Quellen sagt, wie eng die Hände greifen oder was das bewirkt. Der alte Satz „mehr Trizeps und innere Brust“ ist nicht übernommen. Steht in `abweichung`. |
| Bild | Schemawerte ohne Quelle | Neigung des Polsters (senkrecht), Lage des Drehpunkts (100 Einheiten über den Enden des Wegs, mittig über dem Weg), Länge des Hebels (rund 103 Einheiten), Höhe und Länge von Sitz und Gestell; Griff 12,6 bis 15,2 Einheiten unter der Schulter (Brustmitte, [1]), Weg 14 bis 60 Einheiten vor der Schulter (seit X3c2-E9, 15.11.; vorher 12 bis 60, Griffhöhe bis 15,5, Start 147 Grad): der Start liegt auf Höhe der Vorderseite der Brust ([0], [1], Grenze), der Ellbogen dann hinter dem Körper (am Start 144,6 Grad, am Ende rund 17 Grad gebeugt). Länge des Hebels jetzt rund 102,6 Einheiten. Die Seitenansicht zeigt weder die Ellbogenstellung (ACE: seitlich am Körper, NASM: etwa 45 Grad) noch die Griffbreite. |

Nicht belegt, weggelassen: Atmung beim Zurückführen (keine Quelle), Tempo in Sekunden (keine Quelle), Gewicht, Ellbogen nach außen und Schultern zu den Ohren als Bild (von der Seite nicht sichtbar), Gesäß hebt ab (keine Quelle nennt es für die Maschine), Variante einarmig oder ohne Lehne (ACE nennt sie nur als „schwerer“; kein Einsteiger-Satz belegt).

## Dip-Maschine: ungebaut

Gesucht für die sitzende Maschine (Griffe seitlich, Druck nach unten, X3c-E8), kein tragfähiges Paar aus zwei Quellen mit einer Fachorganisation gefunden:

| Fundstelle | Befund |
|---|---|
| Physitrack, „Seated triceps dip machine“ (us.physitrack.com/home-exercise-video/seated-triceps-dip-machine; Physitrack PLC, Anbieter einer Übungs-App, keine Fachorganisation) | lesbar. Drei Sätze: „Sit upright with your hands on the handles, your elbows should be bent to a 90 degree angle.“, „Contract your triceps, pushing down and straightening your arms.“ Keine Sitzhöhe, keine Fehler, kein Abbruch |
| WeightTraining.guide, „Machine triceps dip“ (Seite einer Einzelperson „Dr SAL“ ohne genannte Qualifikation; keine Fachorganisation) | lesbar. Rücken am Polster, Hebel nah am Körper, Rumpf aufrecht, Ellbogen am Körper; Fehler: Schultern hochziehen, Ellbogen hart durchdrücken, vorbeugen mit weitem Griff (Pectoralis); „Hold for a count of two“ (Sekundenangabe) |
| ISSA, „Mastering Triceps Dips“ (issaonline.com/blogs/corrective-exercise/mastering-triceps-dips-proper-form-variations-and-more; Verband) | lesbar, beschreibt Bank-, Stuhl-, Barren- und Ringdips, keine sitzende Maschine. Nicht übertragen (X3c-E8) |
| NASM Exercise Library, „Bench Dips“ | Bankdip, keine Maschine. Nicht übertragen |
| Munson Healthcare „Weight Machine Guide“ (Cybex) | enthält Chest Press, keinen Seated Dip |
| ACE Exercise Library | Suche liefert Chest Press, Triceps Pushdown, Triceps Extension, keinen Seated Dip |
| Weitere Treffer: Hersteller- und Händlerseiten (Hoist, Life Fitness, Skelcore, Precor), Apps (Jefit, Fitbod, Fitwill, Lyfta), Blogs (5percentnutrition, Sportskeeda) | keine Fachorganisation, nicht gelesen |

Ergebnis: keine Fachorganisation beschreibt die sitzende Dip-Maschine. Die Übung bleibt ungebaut (kein Datensatz `exvis2.dipm.*`).

# Paket X3c-2 (Ansicht „oben“, Butterfly)

Abruf am 15.11.2026 mit dem Abruf-Werkzeug (WebFetch), Suche mit WebSearch. Das Werkzeug fasst die Seite zusammen und liefert Zitate in Stücken bis 125 Zeichen; „Wortlaut“ heißt: das Zitat stammt wörtlich aus dem Werkzeug, die Seite selbst habe ich nicht im Ganzen gesehen. Keine Sperre umgangen.

## Butterfly: ungebaut (Stand dieses Laufs)

Die Ansicht „oben“ ist fertig (Code, Bausteine, Prüfung, Tests). Der Datensatz Butterfly steht **nicht** im Repo, weil die Quellen die Pflicht aus X3c2-E6 (mindestens zwei belegte, von oben sichtbare Fehlbilder) nicht tragen und die Form der Maschine zwischen Fachorganisation und übrigen Quellen auseinandergeht. Gefunden und gelesen:

| Idx (Vorschlag) | Quelle | Abruf | Was sie über die sitzende Maschine sagt |
|---|---|---|---|
| 0 | ACE Certified News, „What are the Top 3 Most Effective Chest Exercises?“ (acefitness.org/certifiednewsarticle/3003/what-are-the-top-3-most-effective-chest-exercises/; Schanke, Porcari, Felix, Hendrix, Foster; Verband, `org:true`), Abschnitt „Pec Deck“ | lesbar, Wortlaut Satz für Satz bekommen | Form mit Polstern, an denen die Ellbogen anliegen („wings“), siehe unten |
| 1 | StrengthLog, „How to Do Pec Deck“ (strengthlog.com/pec-deck/; Firmenseite, `org:false`) | lesbar, Wortlaut bekommen | Form mit Polstern |
| 2 | StrengthLog, „How to Do Machine Chest Fly“ (strengthlog.com/machine-chest-fly/; `org:false`) | lesbar, Wortlaut bekommen | Form mit Griffen |

Berichtigt am 15.11. nach der Abnahme BF-Hinweis (BF-1): Auf der ACE-Seite stehen die Wörter „machine fly“ und „butterfly“ nicht, nur „pec deck“ und „Pec Deck Machine“. Dass „Butterfly“ dieselbe Übung ist wie „pec deck“, ist eine eigene Zuordnung (die App nennt die Übung in der alten Darstellung selbst „Pec-Deck“).

Wortlaut aus [0] (je Satz in Stücken ≤ 125 Zeichen vom Werkzeug geliefert; Nummer = Reihenfolge im Abschnitt):
1. „Place your feet flat on the floor, shoulder-width (or wider) apart, and press your back firmly against the back pad.“
2. „Elevate and bend your elbows 75 to 90 degrees at shoulder level, and position them directly against the center of the pad on the rotating portions, sometimes called the 'wings.'“
3. „Slowly push the wings all the way toward the center until they are just about to meet.“
4. „Then slowly reverse the motion back to the starting position.“
5. „Many users will adopt their own technique on this machine to do more weight, which is a big mistake and can result in injury,“ says ACE Exercise Physiologist Mark P. Kelly, Ph.D.
6. „Quite often, the lifter will use too much weight and be unable to complete the full range of motion or will lift the upper back off the back pad to finish the motion.“
7. „Although the researchers in the study reported a high level of muscle activation during the pec deck exercise, recommending its use with clients should be approached with caution.“
8. „This exercise places the shoulder in abduction and external rotation, which is a vulnerable position for the joint (especially the anterior structures).“
9. „Therefore, fitness professionals should avoid using the pec deck exercise with clients who have a history of shoulder dysfunction.“
Dazu aus derselben Seite: Gemessen wurde nur der große Brustmuskel („the pectoralis major muscles of each subject“, EMG); Pec Deck 98 Prozent der Aktivierung des Langhantel-Bankdrückens. Die Pressemitteilung (acefitness.org/about-ace/press-room/press-releases/2930/…) nennt keine Ausführung.

Wortlaut aus [1] (Pec Deck, Polster): „Adjust the the back support and handles, so that you can lean your elbows against the pads“, „while your upper arms are horizontal.“; „Push the pads forward until they meet in front of your body.“; „With control, let the pads go back to the starting position.“ Keine Fehlerliste.
Wortlaut aus [2] (Maschine mit Griffen): „Adjust the back support and handles so you can grip them at shoulder height and get a full range of motion.“ und im selben Abschnitt „…have the handles of the machine in chest height“ (die Seite widerspricht sich selbst); „Your arm should be slightly bent, just so that your elbows won't be overextended.“; „Keep your arms in the same position during the entire movement.“; „With just a slight bend in the arms, push the handles forward until they meet in front of your body.“; „Keep the movement slow and controlled.“; „Make sure that you keep your back against the back rest at all times“; Fehler: Sitz zu hoch oder zu tief belaste die Schultern, Ellbogen nicht leicht gebeugt halten.

Gelesen, nicht als Quelle geführt: Wikipedia „Machine fly“ („the elbow is kept at a constant angle“; Pec Dec: „the hands grip two handles at head height, while the forearms push against two pads at chest height“; Seated lever: „grasping two handles at shoulder height“; verweist auf ExRx, nicht lesbar); Munson Healthcare „Weight Machine Guide“ (Cybex; „Adjust seat height so arms are at or below shoulder height“, „sit facing forward and grasp the handles keeping arms straight“; Herausgeber nicht genannt, Hersteller, und „arms straight“ widerspricht [0] und [2]); Physitrack „Shoulder horizontal abduction on pec dec machine“ (Physitrack PLC, Rückenschulter-Variante, nicht die Brustmaschine); ISSA „Workout Essentials: How to Build a Better Chest“ (nennt „Pec deck machine“ nur als Name); ACE Blog „6 Exercise Swaps“ (nennt „pec-deck machine“ nur als Name); NFPT „Understanding and Training Pectoralis Major“ (nennt nur „Chest fly“); ACE Exercise Library „Standing Chest Fly“ (Kabelzug, nicht übertragen).

Nicht abrufbar: NASM Exercise Library (die Adresse „…/exercise-library/chest-fly-machine“ habe ich selbst gebildet; die Berechtigung für den Abruf wurde nicht erteilt, die Seite habe ich nicht gesehen; in der Trefferliste der Suche zu nasm.org gibt es keine Fly-Maschine, nur „Chest Press Machine“, „Cable Crossover“ und „Two-Arm Standing Cable Fly“); ACE-Übungsbibliothek, Seiten „Weight Machines / Selectorized“ und „Pectorals“ (Abruf nicht erteilt, deshalb nicht bekannt, ob dort eine Fly-Maschine steht; die Suche nach acefitness.org fand keine). ExRx und NASM-Blog nicht versucht (Erfahrung: gesperrt).

### Warum ungebaut

1. **Fehlbilder (X3c2-E6, Pflicht: mindestens zwei, belegt, von oben sichtbar).** Belegt ist nur der Satz [0] Nr. 6 mit zwei Fehlern. „Bewegungsumfang nicht vollständig“ ist von oben sichtbar (die Flügel bleiben vor der Mitte stehen). „Oberer Rücken hebt vom Polster ab“ nennt der Plan selbst als nicht sichtbar. Ich habe geprüft, ob das Bild den Fehler zeigen kann: Die Schulter 12 Einheiten nach vorn zu legen und den Ellbogen am Polster zu lassen, ist mit dem Oberarm von 31 Einheiten Länge nicht möglich (waagerechter Abstand Schulter–Ellbogen fiele auf rund 20); ließe ich die Schulter samt Ellbogen, Polster und Drehpunkt nach vorn wandern, sähe das Bild eine Maschine, die sich mit dem Körper bewegt. Beides wäre Erfindung. Kein weiterer Fehler der Maschine steht in einer lesbaren Quelle (für „Arme hinter der Körperlinie“ gibt es keine Quelle; [0] Nr. 8 nennt die Stellung nur „verletzlich“, ohne eine Grenze).
2. **Form der Maschine (X3c-E15).** Die einzige Fachorganisation [0] beschreibt die Form mit Unterarmpolstern (Ellbogen 75 bis 90 Grad, Unterarme senkrecht, Ellbogen am Polster); die Form mit Griffen und leicht gebeugten Ellbogen steht nur bei [2] (keine Fachorganisation). Der Plan verlangt, bei beiden Formen die mit Griffen zu zeigen; dann hätte keine Aussage des Bildes eine Fachorganisation (X3c2-E16). Zeige ich die Polsterform, widerspricht das dem Plan. Diese Entscheidung liegt bei der Hauptsitzung.
3. **Tiefe und Einstellung (X3c2-E17).** Das Ende der Bewegung ist belegt ([0] Nr. 3: „until they are just about to meet“); den Start nennt keine Quelle (wie weit die Arme öffnen). Die Einstellung („Adjust the back support and handles so that you can lean your elbows against the pads while your upper arms are horizontal“) steht nur bei [1], keine Fachorganisation. [0] sagt „shoulder level“ für die Ellbogen.

### Was der nächste Lauf aus den Quellen bauen könnte (Vorschlag, nicht gebaut, nicht im Repo)

| Schlüssel | Aussage (Entwurf, nur was die Quelle sagt) | Fundstelle |
|---|---|---|
| punkt.1 | Rücken fest am Polster; den oberen Rücken am Ende nicht abheben | [0] Nr. 1, Nr. 6 |
| punkt.2 | Ellbogen auf Schulterhöhe, 75 bis 90 Grad gebeugt, mitten am Polster | [0] Nr. 2 |
| punkt.3 | Flügel langsam zur Mitte, bis sie kurz davor sind, sich zu treffen | [0] Nr. 3 |
| punkt.4 | Füße flach, schulterbreit oder weiter | [0] Nr. 1 |
| ablauf | Hinsetzen (Nr. 1); Arme einstellen (Nr. 2); zusammenführen (Nr. 3); zurück (Nr. 4). Atmung: keine Quelle. | [0] |
| tiefe | nur das Ende: bis kurz vor dem Treffen der Flügel | [0] Nr. 3 |
| einst | nur [1] (keine Fachorganisation, `belegOhneOrg`) | [1] |
| fehler | Bewegungsumfang nicht ganz geschafft (wenn der Widerstand zu hoch ist); oberer Rücken hebt ab (nur Text) | [0] Nr. 6 |
| abbruch.note | Stellung der Schulter verletzlich; bei früheren Schulterproblemen nicht ohne Fachperson | [0] Nr. 7 bis 9 |
| Schemawerte ohne Quelle | Öffnung am Start, Breite und Dicke der Polster, Lage des Drehpunkts (über dem Schultergelenk, weil der Oberarm 31 lang ist), Tiefe des Rumpfs, Sitz, Rückenpolster | |

## Butterfly: Hinweis an der alten Darstellung (BF-Hinweis)

15.11.2026, Branch `fix/bf-hinweis`. Die alte Darstellung (`MAP["Butterfly"].h` in `src/data/exvis.js`) trägt einen Hinweis zur Schulter. Quelle ist allein ACE [0] (Abschnitt „Butterfly: ungebaut“ oben, Wortlaut Nr. 1 bis 9). Der Hinweis baut die Übung nicht neu und ändert die Technikzeilen nicht. Die Zeile „Pec-Deck: Hände an den Griffen …“ bleibt zeichengleich.

| Satz des Hinweises (de) | Englisch (Schlüssel in `tl.en.json`) | ACE-Satz [0] | Anmerkung |
|---|---|---|---|
| Titel „Hinweis zur Schulter“ | „Note on the shoulder“ | Nr. 8, Nr. 9 | Überschrift, trägt keine eigene Aussage |
| „Zum Pec Deck schreibt die Fachorganisation ACE (American Council on Exercise):“ | „About the pec deck, the American Council on Exercise (ACE), a professional body, writes that“ | Quelle des Abschnitts | Nennt das Gerät, über das ACE schreibt (BF-3); Name und Art der Organisation; „Verband“ in dieser Datei, „Fachorganisation“ im Text der App |
| „Diese Übung soll man Kunden nur mit Vorsicht empfehlen.“ | „recommending this exercise to clients should be approached with caution.“ | Nr. 7 („recommending its use with clients should be approached with caution“) | Nr. 7 beginnt mit dem Nebensatz zur hohen Aktivierung des Brustmuskels; der Hinweis lässt ihn weg |
| „Sie bringt die Schulter in Abspreizung und Außendrehung (Abduktion und Außenrotation).“ | „It places the shoulder in abduction and external rotation (arm out to the side and turned outward).“ | Nr. 8 („places the shoulder in abduction and external rotation“) | Die Klammer im Englischen („arm out to the side and turned outward“) ist eine Erklärung der Begriffe, kein Satz von ACE |
| „ACE nennt das eine verletzliche Stellung für das Gelenk, vor allem für seine vorderen Strukturen.“ | „ACE calls this a vulnerable position for the joint, especially its anterior (front) structures.“ | Nr. 8 („a vulnerable position for the joint (especially the anterior structures)“) | „(front)“ im Englischen ist eine Erklärung von „anterior“ |
| „ACE rät Trainern, die Übung bei Kunden nicht einzusetzen, die eine Funktionsstörung der Schulter haben oder hatten.“ | „ACE says fitness professionals should avoid using the exercise with clients who have a history of shoulder dysfunction.“ | Nr. 9 („fitness professionals should avoid using the pec deck exercise with clients who have a history of shoulder dysfunction“) | „Funktionsstörung“ für „dysfunction“; „haben oder hatten“ für „have a history of“ (BF-2: „history of“ schließt bestehende Beschwerden ein; nur de, en bleibt) |
| „ACE beschreibt die Maschine mit Polstern, an denen die Ellbogen anliegen; das Bild hier zeigt Griffe.“ | „ACE describes the machine with pads that the elbows rest against; the picture here shows handles.“ | Nr. 2 („position them directly against the center of the pad“) | Berichtigt am 15.11. (BF-E10), siehe unten. Der zweite Halbsatz („das Bild hier zeigt Griffe“) ist eine Aussage über das eigene Bild (`MAP["Butterfly"].n`), nicht über ACE |
| „Quelle: ACE Certified News, „What are the Top 3 Most Effective Chest Exercises?“, Abschnitt „Pec Deck“.“ | „Source: ACE Certified News, “What are the Top 3 Most Effective Chest Exercises?”, section “Pec Deck”.“ | [0] | Titel, Abschnitt wie in der Tabelle oben |

Berichtigt am 15.11. (BF-E10): Der Satz hieß zuerst „Polstern für die Unterarme“. Das steht nicht im Wortlaut Nr. 2 (dort liegen die Ellbogen mitten am Polster; „Unterarmpolster“ war nur die Zusammenfassung unter „Warum ungebaut“ 2), deshalb steht jetzt „Polstern, an denen die Ellbogen anliegen“. Zur Abnahme (BF-E8) bleibt: „Abspreizung“ und „Außendrehung“ als deutsche Wörter für „abduction“ und „external rotation“ gegen die Seite zu prüfen.

Berichtigt nach der Abnahme (BF-E11): Der erste Satz nennt jetzt das Pec Deck (BF-3, de und en), der vierte Satz de lautet „… nicht einzusetzen, die eine Funktionsstörung der Schulter haben oder hatten“ (BF-2). Die Fundstellen ACE Nr. 7 und Nr. 9 bleiben. Zu BF-1 siehe den Absatz unter der Tabelle in „Butterfly: ungebaut“.

Nicht übernommen: Nr. 1, 3, 4, 5, 6 (Ausführung, Fehler; der Hinweis gibt keine Technik an), die EMG-Angaben (98 Prozent).

## Aufrechtes Rudern Kabel: Hinweis an der alten Darstellung (AR-Hinweis)

15.11.2026, Branch `fix/ar-hinweis`. Die alte Darstellung (`MAP["Aufrechtes Rudern Kabel"].h` in `src/data/exvis.js`) trägt einen Hinweis zur Schulter. Er gibt nur wieder, was ACE im Artikel schreibt. Technikzeilen, Vorlage `upright_row`, Bild und Muskelkarte bleiben zeichengleich.

Quelle: ACE Expert Article, „Train This, Not That: The Upper-body Edition“ (Shana Verstegen), Abschnitt „Upright row“. Adresse (aus der Suche): https://www.acefitness.org/resources/pros/expert-articles/5277/train-this-not-that-the-upper-body-edition/

Abrufart: 15.11.2026, Abruf-Werkzeug (WebFetch) mit Bitte um wörtliche Zitate in Stücken bis 120 Zeichen; Adresse über die Suche. Die ganze Seite wurde nicht gesehen, nur diese Stücke. Der Abruf wurde zweimal gemacht (Abschnitt, dann Einleitung). Die Seite war nicht gesperrt. Kein Spiegel, kein Archiv.

Gesehener Wortlaut, Einleitung:
- E1: „Once again, we are visiting some common exercise selections and identifying which ones may not be the safest option“ und „for achieving your goals.“
- E2: „And while many people can safely complete these exercises and gain some benefit, most people who come to the gym“ und „don’t have the mobility or strength to safely complete them.“

Gesehener Wortlaut, Reihenfolge der Übungen (Titel): „Kipping Pull-Ups“, „Upright Row“, „Plyometric Push-ups“, „Wide-grip Bench Press“, „Overhead Barbell Press“. Die Seite hat keine Überschriften „Not That“ oder „Do This“ je Übung; je Abschnitt stehen „Goal:“ und „Replace With:“.

Gesehener Wortlaut, Abschnitt „Upright row“:
- U2: „Because grabbing the bar in an overhand grip causes your shoulders to become internally rotated,“ und „you tend to run out of space while raising your elbows to complete an upright row.“
- U3: „Every time you raise weight in this internally rotated position, tendons and nerves are pinched“ und „while the head of the humerus bangs up against the acromioclavicular joint (at the top of the shoulder).“
- Ziel: „Goal: Strengthen the deltoids, particularly the medial deltoids“
- U4: „Replace With: Dumbbell lateral raises“
- U5: Ein Kabelzug kommt im Abschnitt nicht vor. Der Artikel sagt nicht ausdrücklich, man solle die Übung lassen oder meiden; er nennt einen Ersatz.

Vergleich mit den Zitaten U1 bis U5 im Plan: U1 (Einleitung) wörtlich bestätigt. U2, U3 und U4 wörtlich bestätigt (in Stücken, die zusammen den Satz ergeben). U5 bestätigt (kein Kabelzug; kein ausdrückliches „lassen“). Der Satz mit „(at the top of the shoulder)“ steht so im Artikel; die App-Fassung gibt ihn ohne Klammer wieder („at the top of the shoulder“). Das Abruf-Werkzeug gab nicht an, dass der Artikel „tend to“ oder „Every time“ anders formuliert; beides steht oben im Wortlaut.

| Satz des Hinweises (de) | Englisch (Schlüssel in `tl.en.json`) | Wortlaut von ACE (selbst gesehen) | Anmerkung |
|---|---|---|---|
| Titel „Hinweis zur Schulter“ | „Note on the shoulder“ | Abschnitt „Upright row“ | Überschrift, trägt keine eigene Aussage; Schlüssel schon vorhanden (BF) |
| „Zum aufrechten Rudern schreibt die Fachorganisation ACE (American Council on Exercise):“ | „About the upright row, the American Council on Exercise (ACE), a professional body, writes that“ | Quelle des Abschnitts | Nennt die Übung, über die ACE schreibt; Name und Art der Organisation (Fachorganisation nach AS-E8) |
| „Der Griff von oben an der Stange dreht die Schultern nach innen (Innenrotation).“ | „grabbing the bar in an overhand grip causes the shoulders to become internally rotated (turned inward).“ | U2: „Because grabbing the bar in an overhand grip causes your shoulders to become internally rotated,“ | Klammern „(Innenrotation)“ und „(turned inward)“ sind Worterklärungen, kein Wortlaut von ACE |
| „Dadurch geht beim Heben der Ellbogen meist der Platz aus.“ (AR-2, Abnahme AS-Quellen; vorher „wird … der Platz knapp“) | „Because of this, you tend to run out of space while raising your elbows.“ | U2: „you tend to run out of space while raising your elbows to complete an upright row.“ | „meist“ gibt „tend to“ wieder |
| „Jedes Mal, wenn man in dieser Stellung Gewicht hebt, werden laut ACE Sehnen und Nerven eingeklemmt, und der Kopf des Oberarmknochens stößt oben an der Schulter gegen das Schultereckgelenk.“ | „According to ACE, every time you raise weight in this internally rotated position, tendons and nerves are pinched while the head of the humerus (upper arm bone) bangs up against the acromioclavicular joint at the top of the shoulder.“ | U3: „Every time you raise weight in this internally rotated position, tendons and nerves are pinched“ und „while the head of the humerus bangs up against the acromioclavicular joint (at the top of the shoulder).“ | „(upper arm bone)“ ist eine Worterklärung. „Oberarmknochen“ für „humerus“ und „Schultereckgelenk“ für „acromioclavicular joint“ sind deutsche Fachwörter dafür |
| „ACE führt die Übung in einer Liste von Übungen, die möglicherweise nicht die sicherste Wahl sind,“ (AR-1, Abnahme AS-Quellen, eigener Abruf; vorher „die nicht die sicherste Wahl sein können“, das las sich als „unmöglich die sicherste Wahl“; E1 „may not be the safest option“) | „ACE lists the exercise among those that may not be the safest option“ | E1: „identifying which ones may not be the safest option“; „Upright Row“ steht unter den fünf Übungen des Artikels | Der Artikel sagt in der Einleitung „which ones“ über die ausgewählten Übungen; der Hinweis zählt den Titel „Upright Row“ dazu |
| „und nennt als Ersatz das Seitheben mit Kurzhanteln.“ | „and names dumbbell lateral raises as a replacement.“ | U4: „Replace With: Dumbbell lateral raises“ | |
| „ACE spricht von einer Stange im Griff von oben; einen Kabelzug nennt der Artikel nicht.“ | „ACE refers to a bar in an overhand grip and does not mention a cable;“ | U2 („the bar in an overhand grip“); U5 | „einen Kabelzug nennt der Artikel nicht“ ist die Beobachtung des Abrufs (nur im Abschnitt „Upright row“ gesehen) |
| „Das Bild hier zeigt die Übung am Kabelzug.“ | „the picture here shows the exercise on a cable machine.“ | | Aussage über das eigene Bild, kein Wortlaut von ACE |
| „Quelle: ACE Expert Article, „Train This, Not That: The Upper-body Edition“ (Shana Verstegen), Abschnitt „Upright row“.“ | „Source: ACE expert article, “Train This, Not That: The Upper-body Edition” (Shana Verstegen), section “Upright row”.“ | Titel und Abschnitt der Seite | Der Autorenname stammt aus dem Plan und der Autorenseite in der Suche (acefitness.org, „Shana Verstegen“); auf der abgerufenen Seite selbst hat das Werkzeug ihn nicht zitiert |

Welche Klammern Worterklärungen sind (kein Wortlaut von ACE): „(Innenrotation)“, „(turned inward)“, „(upper arm bone)“. „(American Council on Exercise)“ ist der ausgeschriebene Name von ACE. Der Satz „Das Bild hier zeigt die Übung am Kabelzug“ ist eine Aussage über das eigene Bild.

Nicht übernommen: Ziel „Strengthen the deltoids, particularly the medial deltoids“, die Aussagen der Einleitung zu Beweglichkeit und Kraft (E2) und zum Wort „safer“. Der Hinweis rät nichts und stellt keine Diagnose.


## Paket X4a: Latzug (Pulldown breit, mit dem Namen „Pulldown mittel“ als Alias; „Pulldown eng“ bleibt bei der alten Darstellung)

Datensatz „Pulldown breit“, `abgenommen:true` seit `1ec8959` (Freischaltung nach der Nachprüfung Opus vom 15.11.2026 am Stand `c032eb8`, Urteil „freigegeben mit Auflagen“: NPX-1 mittel, NPX-7 niedrig; beide erledigt, siehe unten und `docs/design-2.0/FORTSCHRITT-EXVIS2.md`). **Behebung nach der Abnahme (15.11.2026):** Der Alias „Pulldown eng“ entfällt (PD-1), das Fehlbild „Hohlkreuz“ entfällt (PD-6). Die mit „Bericht der Abnahme“ gekennzeichneten Wortlaute unten stammen aus dem Bericht der Abnahme (`docs/TESTREPORT.md`, „Abnahme X4a: Latzug, dazu NP4-1“), **nicht aus einem neuen Abruf durch den Bauer der Behebung**; die Nachprüfung ruft sie neu ab. Texte `exvis2.pd.*`. Abruf am 15.11.2026 mit WebSearch (Adressen) und WebFetch. Das Abruf-Werkzeug liefert teils Wortlaut in kurzen Stücken, teils Zusammenfassungen. **Als Wortlaut gilt nur, was in Anführungszeichen steht und vom Werkzeug als Zitat kam.** Sinngemäß Gelieferte ist als „sinngemäß“ gekennzeichnet und trägt keinen Satz allein.

| Idx | Quelle | Abruf |
|---|---|---|
| 0 | ACE Exercise Library, „Seated Lat Pulldown“, Id 158 (acefitness.org/resources/everyone/exercise-library/158/seated-lat-pulldown/; Verband; Leitquelle) | lesbar. Erster Abruf nur Zusammenfassung mit zwei Zitaten; zweiter Abruf (Zitate in kurzen Stücken) lieferte den Wortlaut der Schritte. |
| 1 | NFPT, „Proper Form for a Lat Pulldown“ (nfpt.com/proper-form-for-a-lat-pulldown/; Verband) | lesbar, Wortlaut in kurzen Stücken beim zweiten Abruf |
| 2 | NASM, „The Biomechanics of the Lat Pulldown: Muscles, Grips, and Form“ (nasm.org/resource-center/blog/training/the-biomechanics-of-the-lat-pulldown-muscles-grip-and-form; Verband, Fachartikel; Autor Brian Sutton) | lesbar, Wortlaut in kurzen Stücken |
| 3 | ISSA, „Lat Pulldown Exercise Guide: Benefits, Variations, Mistakes“ (issaonline.com/blog/post/lat-pulldown-exercise-guide-benefits-variations-mistakes; Verband, Fachartikel) | lesbar, Wortlaut in kurzen Stücken |

### Wortlaut (selbst abgerufen)

[0] ACE: „adjusting the thigh pad to fit firmly against the top of your thighs“; „Stiffen (“brace”) your abdominal muscles to stabilize your spine“; „attempt to avoid any arching of your low back throughout the exercise“; „firmly gripping the bar with both hands“; „depress and retract your scapulae (pull shoulders back and down)“; „attempt to hold this position throughout the exercise“; „Lean back slightly (no more than a 30 degree angle)“; „Maintain your head aligned with your spine.“; „Slowly exhale and initiate the downward pull“; „pulling the bar downward towards the top or mid-section of your chest“; „drives your elbows directly down towards the floor“; „Avoid any additional backwards lean during the pull movement.“; „your elbows no longer moving downward, but now beginning to move backwards“; „Pause momentarily, then slowly return to your starting position“; „should be performed without compromise to the shoulder or low back“; „places additiomnal stresses into the shoulder joint“ (Schreibweise der Quelle, aus dem ersten Abruf). Nur sinngemäß (zweiter Abruf, Zusammenfassung): Zug, bis die Stange die Brust fast oder ganz berührt; Zurück, bis die Ellbogen gestreckt sind und die Schulterblätter leicht steigen; Zielbereich Rücken, Stufe Beginner.

[1] NFPT: „Sit on the seat with legs bent and thighs under the thigh pads.“; „Keep the feet flat on the floor (adjust the seat height accordingly).“; „Grasping the bar with a closed, pronated grip.“; „if the bar is entirely straight, use a grip that is wider than shoulder-width“; „The elbows should be fully extended with the selected load suspended“; „Lean slightly backward and extend the neck“; „create a clear path for the bar to pass by the face“; „Continue pulling the bar down and toward the body until it lightly touches the clavicles.“; „Maintain the same torso position“; „do not use momentum“; „Slowly and in a controlled fashion, guide the bar back up to the starting position.“; Fehlerliste: „Improper seat height“, „Hands too close together or too far apart on the bar“, „Not using a full range of motion to perform the movement“, „Pulling the bar behind the neck“, „Leaning the torso too far back“, „Using momentum or a jerking motion to lift more weight than is reasonable“, „Pulling the bar to the hips and not the clavicle“.

[2] NASM: Überschriften „Wide Overhand Grip“, „Shoulder-Width Overhand Grip“, „Underhand Grip“, „Neutral Grip“ (kein „narrow“). „Set clients up with a tall posture, feet planted, and thighs secured beneath the pad.“; „A slight lean back is fine, but the torso should remain stable throughout the set.“; „Before pulling, cue the client to depress the shoulder blades by pulling the shoulders away from the ears.“; „From there, drive the elbows down and toward the ribs while bringing the bar toward the upper chest.“; „Control the movement in both directions.“; „One variation that's generally best avoided is the behind-the-neck pulldown.“; Fehler: „Excessive leaning or swinging.“, „Forward head posture as fatigue sets in.“, „Pulling primarily with the arms.“, „Shrugged shoulders throughout the pull.“

[3] ISSA: „Place both hands on the lat pulldown bar with a wide overhand grip.“; „Keeping your feet flat on the floor, begin pulling the bar toward chin level.“; „Avoid pulling the bar further than chest level.“; „Maintain a straight back, keep your elbows tucked, and squeeze your shoulder blades together.“; „Then slowly return the bar to the starting position.“; „Wide grip: The wide grip lat pulldown involves placing your hands on the bar with a wider than shoulder width distance between them.“; „Narrow grip (close grip): The close grip lat pulldown involves placing your hands on the bar with a narrower than shoulder width distance between them.“; „The goal is to have a moderate to wide overhand grip.“; „The most common mistakes during a lat pulldown include using too much momentum, pulling the bar too far, and arching the back.“; „Gripping onto the bar too wide can place excessive stress on the shoulders and pecs.“ Bericht der Abnahme, ISSA: „The goal is to have a moderate to wide overhand grip.“ und direkt danach „You can also apply this to the narrow underhand grip.“; die Listenzeile „Narrow grip (close grip)“ nennt keine Griffart. Ein enger Obergriff steht in keiner der vier Quellen im Wortlaut.

| Schlüssel | Aussage | Fundstelle |
|---|---|---|
| sub | Du sitzt, Oberschenkel unter dem Polster; Stange von oben nach unten zur oberen Brust | [1] „thighs under the thigh pads“; [0] „towards the top or mid-section of your chest“; [2] „toward the upper chest“. Der Bereich Rücken steht nur in der Zusammenfassung von [0] (sinngemäß); der Text nennt ihn nicht. |
| punkt.1 | Leicht zurücklehnen, Oberkörper stabil, beim Ziehen nicht weiter zurück, ACE nennt höchstens 30 Grad | [0] „Lean back slightly (no more than a 30 degree angle)“, „Avoid any additional backwards lean during the pull movement.“; [1] „Lean slightly backward“; [2] „A slight lean back is fine, but the torso should remain stable throughout the set.“ Auslegung: ACE sagt nicht, wovon aus der Winkel gemessen wird. Der Text sagt nur „ACE nennt dafür höchstens 30 Grad“; das Bild misst gegen die Senkrechte (Eigenannahme, in `abweichung` genannt). **Nachtrag NPX-1 (Auflage der Nachprüfung vom 15.11.2026):** neuer Satz „Spann den Bauch an und mach kein Hohlkreuz.“ (en „Brace your abs and do not arch your low back.“), Beleg `punkt.1` jetzt `[0, 1, 2, 3]`. Fundstellen, Wortlaut aus dem Bericht der Nachprüfung, nicht vom Bauer abgerufen: [0] ACE „Stiffen (“brace”) your abdominal muscles to stabilize your spine“ (Bauch) und „attempt to avoid any arching of your low back throughout the exercise“ (Hohlkreuz, die ganze Übung); [3] ISSA „To get the most out of your pulldowns and prevent injury, avoid arching your back.“ |
| punkt.2 | Schulterblätter zurück und nach unten, weg von den Ohren, beim Ziehen halten; oben mit gestreckten Armen dürfen sie leicht steigen | [0] „depress and retract your scapulae (pull shoulders back and down)“, „attempt to hold this position throughout the exercise“; [2] „depress the shoulder blades by pulling the shoulders away from the ears“. Bericht der Abnahme (PD-8), [0]: „then allow your scapule to rise slightly.“ (beim Rückweg); der Satz „Oben, mit gestreckten Armen, dürfen die Schulterblätter leicht steigen“ ist der Vorschlag der Abnahme. |
| punkt.3 | Ellbogen nach unten zum Boden; Stange vor dem Gesicht nach unten zur oberen Brust, nicht hinter den Nacken | [0] „drives your elbows directly down towards the floor“; [1] „for the bar to pass by the face“, Fehler „Pulling the bar behind the neck“; [2] „toward the upper chest“, „behind-the-neck pulldown“ („One variation that's generally best avoided is the behind-the-neck pulldown.“, „it places the shoulders and neck in less favorable positions without providing meaningful advantages“). Quellen und Wortlaut nach dem Bericht der Abnahme (PD-3, PD-4); Belege `[0, 1, 2]`. „Obere oder mittlere Brust“ ([0]) steht nicht mehr im Punkt, damit er der Tiefe folgt (Schlüsselbeine). |
| punkt.4 | Kopf in einer Linie mit der Wirbelsäule, nicht nach vorn | [0] „Maintain your head aligned with your spine.“; [2] Fehler „Forward head posture as fatigue sets in.“ |
| punkt.5 | Obergriff, fest mit beiden Händen; breit = breiter als schulterbreit, mittel = schulterbreit; nicht zu weit greifen (ISSA) | [0] „firmly gripping the bar with both hands“; Obergriff: [1] „closed, pronated grip“, [3] „wide overhand grip“, [2] „Overhand Grip“; breit: [1] „wider than shoulder-width“, [3] „wider than shoulder width“; mittel (schulterbreit): [2] Überschrift „Shoulder-Width Overhand Grip“, [3] „moderate to wide overhand grip“. Warnung (Bericht der Abnahme, PD-2): [3] „Gripping onto the bar too wide can place excessive stress on the shoulders and pecs.“; [1] Fehlerliste „Hands too close together or too far apart on the bar“. Zur Wirkung der Breite steht im Text nichts (X4-E2). Auslegung: „mittel“ = schulterbreit nach NASM; ob der Katalogname „mittel“ genau schulterbreit meint, sagt keine Quelle. **Eng entfällt (PD-1):** Keine der vier Quellen nennt einen engen Obergriff (Bericht der Abnahme, [3] ISSA: „narrow underhand grip“ im Untergriff; NASM kennt keinen engen Griff). Das Maß „schmaler als schulterbreit“ ([3]) steht deshalb nicht im Text, nur in `abweichung`. |
| ablauf.1 | Sitzhöhe so einstellen, dass die Füße flach am Boden stehen; Oberschenkel fest unter dem Polster | [0] „adjusting the thigh pad to fit firmly against the top of your thighs“; [1] „Keep the feet flat on the floor (adjust the seat height accordingly).“ (Wortlaut nach dem Bericht der Abnahme, PD-5: „accordingly“ heißt „passend dazu“, nicht „danach“); [2] „thighs secured beneath the pad“ |
| ablauf.2 | Hoch zur Stange, fest mit beiden Händen, Arme nach oben gestreckt; Schulterblätter zurück und unten; Bauch an, kein Hohlkreuz; leicht zurücklehnen | [0] „firmly gripping the bar with both hands“, „While your arms are extended overhead“, „depress and retract your scapulae“, „Stiffen (“brace”) your abdominal muscles“, „avoid any arching of your low back“, „Lean back slightly“; [1] „The elbows should be fully extended …“, „Lean slightly backward“; [2] „depress the shoulder blades“ |
| ablauf.3 | Stange nach unten zur oberen Brust, Ellbogen zum Boden, nicht weiter zurücklehnen; langsam ausatmen beim Zugbeginn | [0] „Slowly exhale and initiate the downward pull“, „towards the top or mid-section of your chest“, „drives your elbows directly down towards the floor“, „Avoid any additional backwards lean during the pull movement.“ Die Atmung steht nur bei ACE. Für den Rückweg nennt keine Quelle eine Atmung: im Text keine Atemzeile. |
| ablauf.4 | Kurz anhalten, langsam und kontrolliert zurück, am Start Ellbogen gestreckt | [0] „Pause momentarily, then slowly return to your starting position“; [1] „Slowly and in a controlled fashion, guide the bar back up to the starting position.“, „The elbows should be fully extended …“ (Startstellung); [2] „Control the movement in both directions.“ Keine Sekundenangabe. |
| tiefe | Bis die Stange die Schlüsselbeine leicht berührt, nicht weiter als bis auf Brusthöhe; aufhören, wenn die Ellbogen nach hinten wandern; weiter ziehen belastet die Schulter zusätzlich | [1] „Continue pulling the bar down and toward the body until it lightly touches the clavicles.“; [3] „Avoid pulling the bar further than chest level.“; [0] „your elbows no longer moving downward, but now beginning to move backwards“, „places additiomnal stresses into the shoulder joint“. **Entscheidung (X4a-E4, eigene Auslegung der Regel „früheste Grenze, die eine Fachorganisation als Grenze nennt“):** Es gelten alle drei zugleich; die früheste Stelle ist die Berührung der Schlüsselbeine (NFPT). ACE („fast oder ganz die Brust“, nur sinngemäß) und ISSA („chin level“ als Richtung, „chest level“ als Grenze) enden später oder widersprechen sich. Das Bild endet mit der Stange 15,5 Einheiten vor und 6 Einheiten unter dem Schultergelenk im Rumpfsystem (Schemawert, kein Maß einer Quelle). |
| einst | Sitzhöhe so einstellen, dass die Füße flach am Boden stehen; Polster fest auf den Oberschenkeln | [0], [1], [2] wie ablauf.1 (PD-5). Keine eigene Angabe zur Höhe. |
| fehler.1 | Zu weit zurückgelehnt, auch mit Schwung | [0] „Avoid any additional backwards lean during the pull movement.“; [1] Fehler „Leaning the torso too far back“, „Using momentum or a jerking motion …“; [2] Fehler „Excessive leaning or swinging.“. Das Fehlbild liegt mit 40 Grad klar über den 30 Grad von ACE. Eine Begründung (Folge) nennt kein Satz des Textes. |
| fehler.2 | Kopf nach vorn geneigt (bisher fehler.3); das bisherige Fehlbild „Hohlkreuz“ (fehler.2) entfällt (PD-6) | [2] „Forward head posture as fatigue sets in.“ (nach vorn gehaltener Kopf; das Bild zeigt den Kopf nur nach vorn geneigt, nicht vorgeschoben, deshalb Titel und `why` „geneigt“/„kippt“, PD-7, Wortlaut nach dem Bericht der Abnahme); Abhilfe [0] „Maintain your head aligned with your spine.“ Belege `[0, 2]`. |
| abbruch.1 bis .4 | Schmerz, Ausstrahlen, Taubheit, Schwindel, Technikverlust | Plan-Regel (`regel`). |
| abweichung | ACE ohne Breite und Griffart; NFPT „Hands too close together or too far apart“ ohne Maß; ISSA warnt vor zu weitem Griff („Gripping onto the bar too wide …“); ISSA nennt „narrow“ nur im Untergriff, einen engen Obergriff nennt keine Quelle (PD-1, Bericht der Abnahme); Tiefe (NFPT, ACE, ISSA widersprechen sich); Kopf (NFPT „Lean slightly backward and extend the neck to create a clear path“, im Text als Streckung der Halswirbelsäule, Kopf nach hinten, PD-9; ACE „aligned with your spine“) | [0] bis [3], Wortlaut wie oben |

**Nicht als Fehlbild gebaut (in `abweichung` offengelegt, X4a-E13):** „Stange hinter den Nacken“ ([1] Fehler „Pulling the bar behind the neck“, [2] „generally best avoided“; steht auch in `punkt.3.s`) und „Hohlkreuz“ ([0] „attempt to avoid any arching of your low back throughout the exercise“, [3] „The most common mistakes … include … arching the back.“; steht in `ablauf.2.s` und `abbruch.3`). Das Schema-Bild kann beides nicht ehrlich zeigen (Hohlkreuz: der Bogen im unteren Rücken war im Bild nicht zu sehen, der Ring lag vorn; Abnahme PD-6). Fehlbild „Schultern hochgezogen“ ([2] „Shrugged shoulders throughout the pull.“) nicht gebaut (Rundung von Schulter und Hals trägt das Modell nicht). **Nicht übernommen:** Aussagen zur Wirkung der Griffbreite (NASM „Places greater emphasis on the lats“, „Increases biceps involvement“; ISSA „more stress on the arms and forearms“), Untergriff, Neutralgriff, „tall posture“, „squeeze your shoulder blades together“ (ISSA; widerspricht ACE „depress and retract“ nicht, wird aber nicht gebraucht).

**Schemawerte, die kein Satz trägt:** Neigung des Oberkörpers 12 Grad zur Senkrechten; Arme am Start gestreckt, 15 Grad aus der Senkrechten nach vorn; Lage von Polster, Pfosten und Rolle; Projektionsfaktor der Oberarme (`uk` 0,7 bis 1, in der Mitte nach PD-12 mit a 86,5 und e 103,5, Ellbogen bei breitem Griff seitlich); Stange am Ende 15,5 vor und 6 unter der Schulter.

## Paket X4b: Rudern vertikal eng (Teil 1, 15.11.2026)

Datensatz `Rudern vertikal eng`, Texte `exvis2.mrow.*`. Quellen: [0] ACE Exercise Library „Seated Row“, Id 168 (acefitness.org/resources/everyone/exercise-library/168/seated-row/); [1] NASM Exercise Library „Seated Machine Row Close Grip“ (nasm.org/resource-center/exercise-library/seated-machine-row-close-grip). Zur zweiten Fachorganisation für das Rudern mit Brustpolster siehe den Nachtrag unten (Nacharbeit, 15.11. 14:19).

**Abruf (Bauer, 15.11.):** ACE 168 über `WebFetch` dreimal mit gezielten Fragen (Stücke bis 120 Zeichen; der erste Abruf lieferte eine Zusammenfassung mit Zitaten). NASM über `www.nasm.org/resource-center/...` (die Adresse ohne `www` lieferte nur die Seite der Zertifikate, keinen Übungstext). ACE Id 48 einmal. Gesehen heißt: in den Zitaten des Abrufs; ganze Seiten und Satzreihenfolge habe ich nicht gesehen. Zusammenfassungen sind keine Belege und stehen nicht in der Spalte „selbst gesehen“.

| Teilaussage | Kürzel | Wortlaut | selbst gesehen |
|---|---|---|---|
| Griffe etwa auf Schulterhöhe | A1 | „Adjust the seat height to a level that positions the machine handles approximately level, or near level, with your shoulders.“ | ja (ACE 168) |
| Polster berührt die Brust leicht | A2 | „Adjust the position the chest pad to contact your chest lightly.“ | ja |
| Brust beim Ziehen am Polster | GL-2 | „Continue to maintain a neutral wrist position, and contact with your chest against the chest pad.“ (Schritt 2) | ja, im Abruf von ACE 168 (zusätzlich Gegenlesen) |
| Füße | A3 | „Position your feet firmly on the floor or foot pads to stabilize your body.“ | ja |
| aufrecht, Schultern nicht nach vorn | A4 | „Sit upright and extend your arms to grasp the handles without rounding your shoulders forward.“ | ja |
| Handgelenk neutral | A5 | „maintain a neutral wrist position (i.e., wrist in line with your forearms)“; Griffbreite und Griffart stehen nicht da (Frage nach beidem: „nicht genannt“) | ja |
| Bauch anspannen | A6 | „Stiffen („brace“) your abdominal muscles to stabilize your spine“ | ja (Teilzitat) |
| natürliche Krümmung, kein Hohlkreuz | A12, A11 | „Maintain the natural arch in your low back and avoid arching your back throughout the exercise.“; „Avoid leaning back and arching your low back“ | ja |
| Schultern zurück und unten | A8 | „Depress and retract your scapulae (pull shoulders back and down)“ | ja |
| Ausatmen beim Zug (kein Einatmen genannt) | A9 | „gently exhale and perform a pulling movement“ | ja |
| Ellbogen beugen, zur Brust, nah am Körper | A10 | „Flex (bend) your elbows and pull them towards your chest“; „keeping your elbows close to the sides of your body“ (zweiter Teil nur aus dem Plan) | erster Teil ja, zweiter Teil nur Plan |
| Ende: Ellbogen an den Körperseiten vorbei | A14 | „Continue pulling until your elbows pass the sides of your body.“ | ja |
| Kopf | A13 | „attempt to minimize any movement of your head during the movement.“ | ja |
| kurz halten, langsam und kontrolliert zurück | GL-1, A15 | „Pause momentarily then slowly return to your starting position“; „allowing your arms to move forward and elbows to extend (straighten) in a slow, controlled manner“ | ja |
| Schultern beim Rückweg nicht runden | A16 | „Maintain your upright trunk position and avoid forward rounding of your scapulae (shoulder blades).“ | ja |
| nicht zurücklehnen, unterer Rücken | A19 | „reduce unnecessary stresses into your low back by avoiding any backwards lean“ | ja (Teilzitat) |
| Rückenlehne (nicht übernommen) | A7 | „do not press your low back into the back rest.“ | ja |
| Varianten (nicht übernommen) | A17, A18, Schritt 4 | einarmig („Perform unilateral (one arm at a time) pulls“), „Move the chest pad away from your body“; A17 und A18 nur aus dem Plan | einarmig und Polster ja, A17/A18 nur Plan |
| Zielregion der Übung | ACE 168 | „Arms, Back“ (Angabe der Seite); der Datensatz hebt „oberer Rücken“ als Bildhilfe hervor. Das ist eine Auslegung (siehe FORTSCHRITT) | ja |

NASM [1] (Maschine mit Rückenlehne; nur für Unterschiede, GL-9): „Sit on the rowing machine with your back firmly against the backrest“; „your seat adjusted to align the handles with mid-chest height“; „Grab the close grip handles with a neutral or slightly pronated grip.“; „driving your elbows backward“; „Stop just short of full arm extension to maintain continuous muscular tension.“; Fehler: „Rounding the shoulders or leaning forward excessively, compromising posture“. Kein Satz zu Kopf, Atmung oder Pause („Coverage gaps“ laut Abruf: nicht genannt; die Frage war gezielt, aber nur ein Abruf). Alle Zitate selbst gesehen.

ACE Id 48 „Seated Row“ (gezielte Frage): Kabelzug mit schmalem Griff („Use a seated pulley cable machine and a narrow handle“), Ellbogen „backwards close to the rib cage“, Pause und langsames Strecken, keine Brustpolster-Angabe. Widerspricht Id 168 nicht (anderes Gerät, gleiche Ellbogenführung). Steht in `abweichung`.

**Festgelegte Sätze (X4b-E13, zeichengenau, im Test festgehalten):** GL-6 (Untertitel), GL-2 (Punkt 1 und Fehlbild 1), GL-8 (Punkt 3).

**Nicht gebaut, weil der Wortlaut es nicht trägt:** Fehlbild „Rücken rund“ (GL-10); Fehlbild „Hohlkreuz“ (Modell zeigt den Bogen nicht); Fehlbild „Schultern nach vorn gerundet“ (das Modell hat keine Schulterbewegung, nur eine Rundung der Wirbelsäule; sie würde den Rücken rund zeigen); Einatmen; Tempo in Sekunden; Griffbreite und Griffart; Wirkung der Übung.

### Nachtrag Nacharbeit Teil 1 (Plan X4b-E14, N4 und N5; Abruf der Hauptsitzung, nicht des Bauers)

**Abruf A10 (Hauptsitzung, 15.11.2026, 14:19):** ACE 168 „Seated Row“, Stücke bis 120 Zeichen, je Schritt nach jedem Satz gefragt. Eine ganze Seite wurde nicht gesehen. Schritt 1 wurde in diesem Abruf nicht erfragt. Kopfdaten: „Arms, Back“, „Weight Machines / Selectorized“, „Beginner“. Der Bauer hat diesen Abruf nicht wiederholt; der Wortlaut steht hier so, wie ihn der Plan (X4b-E14, N4) überliefert. Die Lücke in A10 (zweiter Satzteil nur aus dem Plan) ist damit geschlossen: Satz 2 von Schritt 2 steht im Wortlaut da.

Schritt 2, vier Sätze:
1. „From this start position with your tors0 vertical, scapulae (shoulder blades) flat against your ribcage“ … „and arms extended, gently exhale and perform a pulling movement.“ (so überliefert; „tors0“ steht dort mit Null)
2. „Flex (bend) your elbows and pull them towards your chest keeping your elbows close to the sides of your body.“
3. „Continue to maintain a neutral wrist position, and contact with your chest against the chest pad.“
4. „Avoid leaning back and arching your low back and attempt to minimize any movement of your head during the movement.“

Schritt 3, vier Sätze:
1. „Continue pulling until your elbows pass the sides of your body.“
2. „Pause momentarily then slowly return to your starting position, allowing your arms to move forward and elbows“ … „to extend (straighten) in a slow, controlled manner, moving the handles away from your body,“ … „stopping when your arms are fully extended.“
3. „Maintain your upright trunk position and avoid forward rounding of your scapulae (shoulder blades).“
4. „Repeat the movement.“

Schritt 4, Satz 6: „Additionally, reduce unnecessary stresses into your low back by avoiding any backwards lean during the pull movements.“

**Zweite Fachorganisation:** Die Hauptsitzung hat zweimal gesucht, einmal frei und einmal nur bei NFPT, ISSA, NSCA, NASM, ACE, Human Kinetics und Cleveland Clinic. Kein Treffer beschreibt die Maschine mit Brustpolster. NFPT „Seated Cable Row“ ist ein Kabelzug und zählt nicht. Es bleibt bei ACE (Leitquelle) und NASM (Maschine mit Rückenlehne, nur für Aussagen, die nicht am Polster hängen). Je Aussage trägt in der Tabelle oben ACE; NASM trägt keine Aussage allein. Der Bauer hat diese Suche nicht wiederholt.

**Begründung für `muskeln:["oberer_ruecken"]` (N5):** Die Hervorhebung ist eine Bildhilfe am Rücken der Figur, keine Aussage über die Wirkung. ACE nennt als Körperteil „Arms, Back“. Kein Text des Datensatzes nennt einen Muskel. Dieselbe Hervorhebung trägt „Kurzhantel Rudern einarmig“ (X2, freigegeben). Das Feld ist ein Pflichtfeld des Motors. Ob die Abnahme das trägt oder auf „Back“ eingrenzen lässt, entscheidet sie selbst.

**Vorsatz (N1):** Die Texte liegen unter `exvis2.mrow.*`. `exvis2.row.*` gehört „Kurzhantel Rudern einarmig“ (`src/data/exvis2.x2.js`); die Zeilen dort sind seit dem Nachtrag wieder zeichengleich mit 2.8.0 (`a75ad70`) und im Test `exvis2.bestand` festgehalten.

### Nachtrag Behebung nach der Abnahme (Plan X4b-E15, 15.11.2026 nachmittags)

**Abruf RV-3 (Bauer, 15.11.2026, 14:08):** Suche nach „NASM exercise library Seated Machine Row Close Grip“ (nur nasm.org), Treffer `https://www.nasm.org/resource-center/exercise-library/seated-machine-row-close-grip`. Abruf mit der Bitte um jeden Satz des Abschnitts „Common Mistakes“, wörtlich, in Stücken bis 120 Zeichen. Der Abschnitt hat fünf Punkte; der Abruf nennt sie so (Zitate des Abrufs, keine ganze Seite gesehen):
1. „Using excessive weight that compromises form or causes jerky movements“
2. „Pulling with arms instead of driving with the back muscles, reducing latissimus engagement“
3. „Not achieving full range of motion, which limits back muscle activation“
4. „Rounding the shoulders or leaning forward excessively, compromising posture“
5. „Allowing momentum to dominate the movement rather than controlled muscular contraction“

Beide Stellen stehen im Wortlaut da: „momentum“ (Punkt 5) und „jerky movements“ (Punkt 1). Zu Punkt 1 ist ehrlich zu sagen: NASM führt den Ruck dort auf zu viel Gewicht zurück. `ablauf.3.s` sagt nur „ohne Schwung und ohne Ruck“ und nennt weder Gewicht noch Ursache.
`ablauf.3.s` hat jetzt `belege` `[0, 1]` (ACE Schritt 2 und 3; NASM „Common Mistakes“, Punkt 5 und Punkt 1). `tiefe.s` (RV-4): „reduce unnecessary stresses into your low back by avoiding any backwards lean“ (ACE Schritt 4, Satz 6) trägt „verringerst du … unnötige Belastung im unteren Rücken“.

## Paket X4c-1: Klimmzug (15.11.2026)

**Vermerk der Hauptsitzung (15.11., nach der Abnahme, KZ-4):** Der Teil über dem Nachtrag ist teilweise überholt durch den Nachtrag X4c-E18 und die Freischaltung `d5db6ef` (z. B. `abgenommen:false`, Sohle 6,9 Einheiten, Q5.W.2 und Q5.W.4 „nicht gebaut“). Es gilt der Nachtrag weiter unten.

Datensatz `Klimmzug` (Obergriff), Texte `exvis2.klimm.*`, `abgenommen:false`. Der Wortlaut je Satz steht in `BELEGE-X4C-KLIMMZUG.md` (Kürzel Q1 bis Q7). Quellen des Datensatzes: [0] ACE Exercise Library „Pull-ups“, Id 191 (Q4, Leitquelle; acefitness.org/resources/everyone/exercise-library/191/pull-ups/); [1] NASM Exercise Library „Pull-Up“ (Q1; nasm.org/exercise-library/pull-up); [2] NFPT „How To Do Pull-Ups“ (Q5; nfpt.com/?p=10925). Alle `org:true`. Nicht Quelle: NASM-Blog (Q6), Untergriff-Texte (Q7), Band-Texte (Q2, Q3).

**Abruf (Bauer, 15.11.2026):** Ich habe die Stellen, auf die ein Satz baut, selbst noch einmal abgerufen (`WebFetch`, gezielte Fragen, Stücke unter 120 Zeichen; ganze Seiten habe ich nicht gesehen): ACE 191 viermal (Schritt 1 und 2; Schritt 3 mit Schluss; „bend“ und „elbows“ in Schritt 2; zweiter Teil des Satzes „Depress and retract“ und Satz „drives your elbows“), NASM Pull-Up einmal (alle Sätze der Schritte 1 bis 4), NFPT zweimal (Anfangsfragen; sechs volle Sätze), dazu eine Suche für die Adresse. Die Adresse von NFPT steht nicht auf der Seite selbst („canonical: steht nicht auf der Seite“); sie kommt aus einer Suche (Treffer „How To Do Pull-Ups“, `https://www.nfpt.com/?p=10925`). Keine Sperre, nichts umgangen. **Ergebnis: Jeder Satz der Tabelle X4c-E14 ist durch den Wortlaut gedeckt; ich habe keinen Satz umgebaut und keinen gemeldet.** Abweichungen vom Wortlaut in `BELEGE-X4C-KLIMMZUG.md`: keine. Rechtschreibfehler der Quelle („elboes“, „prontated“) stehen dort wie in der Quelle, in den Texten nicht.

Selbst gesehen (Zitate des Abrufs):

| Schlüssel (`exvis2.klimm.`) | Teilaussage | Kürzel | Wortlaut (selbst gesehen) |
|---|---|---|---|
| `sub`, `punkt.1.s`, `ablauf.1.s` | Obergriff, Handflächen weg, Stange | Q4.S1.1 | „Stand under the chin-up bar and reach your arms overhead with your palms facing away from you.“ (ACE) |
| `punkt.1.s`, `ablauf.1.s` | Obergriff | Q5.S.1; Q1.S1.1 | „Grip the bar with a firm overhand grip.“ (nur „firm overhand grip“ im Abruf); „Grab the pull-up bar with a 1-1.5x shoulder width grip, palms facing away from you.“ (NASM) |
| `punkt.1.s`, `abweichung` | Griffbreite | Q5.S.2; Q1.S1.1 | „about shoulder-width apart“ (NFPT); „1-1.5x shoulder width grip“ (NASM). ACE: keine Breite (Frage nach Breite und Handflächen: nur der Startsatz) |
| `punkt.1.s`, `ablauf.1.s`, `ablauf.2.s` | Daumen umschließen | Q4.S1.2 | „grasp the handles firmly with a full grip position (thumbs wrapped around the handles).“ |
| `punkt.1.s`, `ablauf.2.s`, `punkt.5.s` | Handgelenk in einer Linie | Q4.S1.4 | „assume a neutral wrist position (i.e., wrist aligned in a straight line with your forearms).“ |
| `ablauf.1.s` | Arme gestreckt hängen, Hals neutral | Q5.S.3 | „Keep your arms straight as you hang from the bar and your neck neutral.“ |
| `punkt.2.s`, `ablauf.2.s` | Schulterblätter zurück und unten, halten | Q4.S1.5; Q1.S1.3, S2.2; Q5.M.1 | „Depress and retract your scapulae (pull shoulders back and down)“ + „and attempt to hold this position throughout the exercise“ (ACE, zwei Stücke, zweiter Teil in eigener Frage bestätigt); „Slightly pack the shoulders back and down.“, „Drive the shoulder blades back and down as you do.“ (NASM); „Start by depressing the scapulae first and keep the shoulders down as you pull yourself upward“ + „towards the bar.“ (NFPT) |
| `punkt.2.s`, `abbruch.3` | Schultern nicht hochziehen | Q5.W.6; Q1.S4.3 | „Do not elevate your shoulders while pulling up.“ (NFPT); „Avoid shrugging the shoulders, arching the lower back, swinging,“ (NASM) |
| `punkt.3.s`, `ablauf.2.s` | Bauch anspannen | Q4.S1.3; Q1.S1.2 | „stiffen („brace“) your abdominal muscles to stabilize your spine.“ (ACE); „Draw in and brace the abs.“ (NASM) |
| `punkt.3.s`, `fehler.1.why` | Körper gerade, nicht schwingen, kein Hohlkreuz | Q4.S2.3; Q5.T.1; Q1.S4.3 | „keep your body aligned vertically to the floor“ + „avoid swinging your body during your upward pull“ (ACE); „Keep your body straight without arching or swinging.“ (NFPT); „Avoid shrugging the shoulders, arching the lower back, swinging,“ (NASM) |
| `punkt.4.s`, `ablauf.3.s` | Ellbogen beugen und gerade nach unten an die Körperseiten | Q4.S2.1, S2.2; Q1.S2.1 | „flexing (bending) your elbows“ + „pulling your elboes down to your sides“; „Attempt to pull in a motion that drives your elbows directly down towards the floor“ + „keeping them positioned in the 3 and 9 o'clock position (aligned with the sides of the trunk).“ (ACE); „until the arms/elbows are packed into the side of the body.“ (NASM) |
| `punkt.5.s`, `fehler.3.why`, `tiefe.s` | Kopf in Linie mit dem Rumpf, nicht vorschieben, Nacken nicht überstrecken | Q4.S1.4; Q1.S4.3; Q5.M.3 | „Align your head vertically with your trunk under your hands“ (ACE); „jutting the head forward or not fully extending the elbows on the descent.“ (NASM); „Do not overextend your cervical spine in an attempt to get your chin over the bar“ (NFPT, voller Satz gesehen) |
| `ablauf.3.a` | Ausatmen beim Hochziehen (nur ACE) | Q4.S2.1 | „Slowly exhale and slowly pull your body upwards“. Beim Ablassen: ACE Schritt 3 gezielt gefragt: „steht nicht auf der Seite“. NASM, NFPT: keine Atmung genannt |
| `ablauf.3.s`, `tiefe.s`, `sub` | Kinn auf Höhe der Stange | Q4.S3.1 | „until your chin is level with the bar or your hands.“ (ACE, Anfang des Satzes „Continue pulling upward“ nach der Satzliste) |
| `ablauf.4.s`, `tiefe.s`, `fehler.2.*` | Kurz halten, langsam ablassen, Arme ganz gestreckt | Q4.S3.2; Q5.M.4, W.1, W.5; Q1.S4.3 | „Pause momentarily then slowly return to your starting position“ + „allowing your arms to extend back overhead until your arms are fully extended.“ (ACE); „Let yourself down in a controlled and even manner“, „Fully extend your elbows in the extended position.“, „Lower your body at a controlled pace“ (NFPT); „or not fully extending the elbows on the descent.“ (NASM) |
| `ablauf.4.s` | Schultern, Handgelenk, Rumpf halten | Q4.S3.3 | „Continue to maintain your shoulder and wrist position, and the vertical alignment of your trunk.“ |
| `abweichung`, `bildnote` | Beine: Kreuzen widerspricht sich | Q4.S1.3; Q5.T.2, T.3, T.4 | ACE „Gently cross one leg over the other to stabilize your lower extremity“; NFPT „Don’t cross ankles during a pull-up.“, „bend your knees and keep ankles together“ + „so long as your feet don’t touch the floor“, „Crossing ankles is a compensation pattern of poor core control.“ |
| `abweichung` | Höhe oben uneins | Q4.S3.1; Q1.S2.1; Q5.M.2 | ACE Kinn auf Höhe der Stange oder der Hände; NASM „driving the chest toward the bar/handles until the arms/elbows are packed into the side of the body“ (Teilstücke); NFPT „Your chest should nearly touch the bar“ + „your chin is over the bar“ |
| `abweichung` | Varianten (nicht im Blatt) | Q4.H.1, H.2 | „wearing a weight belt to which weights are connected.“; „Using a narrow, prontated (palms forward) grip shifts some of the load from your lats“ |
| `abbruch.3` | Griff lässt nach | Q4.S1.2 | „grasp the handles firmly with a full grip position“; sonst Regel (X4c-E13) |

Nicht selbst gesehen: NFPT Q5.T.5 („Try not to cross them!“), Q5.P.1, Q5.W.7; NASM Q1.S4.1 „Repeat.“ (nicht nachgefragt, trägt keinen Satz); Q6 und Q7 (nicht Quelle des Datensatzes). Der Abruf nennt keinen Satz, der einer Aussage der Tabelle widerspricht.

**Lesestärke (Dritter liest den deutschen Satz stärker oder schwächer als die Quelle):**
- `fehler.2.why` (en „NASM says to avoid not fully extending the elbows on the descent“): NASM schreibt „Avoid … or not fully extending the elbows on the descent“. Der englische Satz der Tabelle gibt das wörtlich wieder; der deutsche („NASM sagt: Streck die Ellbogen beim Ablassen ganz.“) macht aus der Vermeidungsliste eine Anweisung. Gleiche Richtung, kein Maß dazu. Keine Änderung, nur gemeldet.
- `ablauf.3.s` „Zieh dich langsam nach oben“: „slowly“ steht nur bei ACE (Q4.S2.1); NASM und NFPT nennen für das Hochziehen kein Tempo (NFPT W.3/W.5: „in control“, „controlled pace“, ohne Richtung). Gleiche Stärke wie die Tabelle sie fest vorgibt; belegt mit [0].
- `punkt.3.s` „Halte den Körper gerade und senkrecht. Schwing nicht und mach kein Hohlkreuz.“: „vertikal“ nur ACE (Q4.S2.3), „kein Hohlkreuz“ NASM und NFPT. Beleg [0, 1, 2] trägt zusammen, nicht je Teilsatz.
- `punkt.2.s` „Zieh zuerst die Schulterblätter nach hinten und unten“: ACE „Depress and retract“, NFPT „depressing the scapulae first“; NASM „Slightly pack“ (leicht). Der deutsche Satz sagt nicht „leicht“. Gemeldet.
- `tiefe.s` „Oben“: ACE „level with the bar **or your hands**“. Der Satz sagt nur „Höhe der Stange“, die engere Grenze (Regel X4c-E8).

**Bild (Schema, Maße am Datensatz):** Stange 15 Einheiten vor dem Schultergelenk (nur Schema, kein Satz hängt daran, steht in `bildnote`); Kopfradius 10,6 für den Anker; Stangenradius 2,8; Beine gestreckt nebeneinander, Sohle 6,9 Einheiten über dem Boden am Start. Maße der Fehlbilder: siehe FORTSCHRITT-EXVIS2, Abschnitt „Paket X4c-1“.

**Nicht gebaut, weil der Wortlaut es nicht trägt oder das Modell es nicht zeigt:** Fehlbild „hochgezogene Schultern“ und „Hohlkreuz“ (Seitenmodell zeigt beides nicht ehrlich; die Warnungen stehen in „Darauf achten“ und `abbruch.3`); Kreuzen der Beine als Anweisung oder Fehler (X4c-E9); Einatmen beim Ablassen (X4c-E10); Folge „Verletzung der Ellbogen“ (NFPT W.2) und „schneller heißt mehr Risiko“ (W.4) (X4c-E12); Sprung an die Stange (ACE S1.2); Gewichtsgürtel und enger Griff nur in `abweichung`.

### Nachtrag X4c-E18 (15.11.2026, Bauer; Plan X4c-E18 ersetzt Sätze der Tabelle X4c-E14)

**Abruf (Bauer, 15.11.2026, nach dem Nachtrag; Stücke unter 120 Zeichen):** Alle drei Sätze stehen im Wortlaut da, keine Abweichung zu `BELEGE-X4C-KLIMMZUG.md`:
- Q5.W.2 (NFPT): „Failure to do so can result in injury to your elbows.“ (folgt auf Q5.W.1 „Fully extend your elbows in the extended position.“)
- Q5.W.4 (NFPT): „The faster you perform this movement, the less control you will have, which in turn will increase your risk of injury.“
- Q4.H.3 (ACE 191, Schluss): „This exercise targets the back muscles effectively, but should be performed without compromise to the shoulder.“ (voller Satz; der Teil „targets the back muscles effectively“ steht nicht in der Anleitung, nur der zweite Teil)

| Schlüssel (`exvis2.klimm.`) | Änderung | Fundstelle je Teilaussage |
|---|---|---|
| `punkt.2.s` | „zuerst“ entfällt; Satz zur Schulter ergänzt | „zurück und nach unten“, „die ganze Übung halten“: ACE Q4.S1.5; „nicht hochziehen“: NFPT Q5.W.6, NASM Q1.S4.3; „ACE sagt: … ohne die Schulter zu beeinträchtigen“: ACE Q4.H.3. „first“ stand nur bei NFPT Q5.M.1 (für „depressing“), nicht bei ACE; darum gestrichen. Q4.H.4 bleibt weg (meint ACEs eigene Anleitung, die App weicht bei den Beinen ab) |
| `punkt.5.s`, `tiefe.s` | „um das Kinn höher zu bringen“ statt „über die Stange“ | „Kopf in Linie“: ACE Q4.S1.4; „nicht nach vorn schieben“: NASM Q1.S4.3 („jutting the head forward“); „Nacken nicht überstrecken“: NFPT Q5.M.3. **Eigene Auslegung (X4-E3 (2)):** „höher“ statt „über die Stange“ verbietet mehr als NFPT, weil die Anleitung selbst nur bis „Kinn auf Höhe der Stange“ zieht; der NFPT-Wortlaut steht nur noch als gekennzeichnetes Zitat in `fehler.3.why` |
| `ablauf.3.s` | „Halte die Schultern unten.“; Belege `ablauf.3` jetzt `[0, 2]` | „Schultern unten beim Hochziehen“: NFPT Q5.M.1 „keep the shoulders down as you pull yourself upward“ (Index 2); alles übrige wie vorher ACE (Index 0) |
| `ablauf.4.s` | NFPT-Warnung angefügt | „Je schneller …“: NFPT Q5.W.4, im Satz mit „NFPT warnt:“ genannt; Belege `ablauf.4` `[0, 2]` tragen sie |
| `fehler.1.h` | „Körper schwingt“ / „Body swinging“ | „Schwung“ klingt nach „momentum“ (nur NASM-Blog Q6, keine Quelle des Datensatzes); die Quellen sagen „swinging“ (Q4.S2.3, Q1.S4.3, Q5.T.1) |
| `fehler.2.why` | NASM als Vermeidungsliste; NFPT-Warnung | NASM Q1.S4.3 „Avoid … or not fully extending the elbows on the descent“; „ganz gestreckte Arme“ ACE Q4.S3.2, NFPT Q5.W.1; Folge „Verletzung der Ellbogen“: NFPT Q5.W.2, mit „NFPT warnt:“ genannt |
| `fehler.3.why` / `fix` | `why`: „höher“; NFPT-Zitat gekennzeichnet | `why` NFPT Q5.M.3 (Zitat „über die Stange“ bleibt im Zitat; der erste Satz „um das Kinn höher zu bringen“ ist die eigene Auslegung); `fix` („Kopf in Linie mit dem Rumpf“) ACE Q4.S1.4. Belege `fehler.3` bleiben `[0, 2]` (der Schlüssel deckt `why` und `fix`) |
| `punkt.3.s` | unverändert; Quellen je Teilaussage | „Bauch anspannen“: ACE Q4.S1.3, NASM Q1.S1.2; „senkrecht“: ACE Q4.S2.3; „schwing nicht“: ACE Q4.S2.3, NASM Q1.S4.3, NFPT Q5.T.1; „kein Hohlkreuz“: NASM Q1.S4.3, NFPT Q5.T.1 („without arching“). Belege `[0, 1, 2]` |
| `bildnote` | ein Satz | „Die Ellbogen bleiben in einer Linie mit den Körperseiten; von der Seite wirkt der Oberarm deshalb kürzer.“ (ACE Q4.S2.2 „aligned with the sides of the trunk“); Rest unverändert |
| `abweichung` | „ACE sagt: …“ statt „ACE zieht / ACE kreuzt“ | ACE Q4.S1.3 „Gently cross one leg over the other to stabilize your lower extremity“ (Grund „um die Beine zu stabilisieren“); sonst wie vorher |

Damit sind die Lesestärke-Punkte zu `fehler.2.why` (de NASM als Anweisung) und `punkt.2.s` („zuerst“, jetzt gestrichen) oben erledigt. Q5.W.2 und Q5.W.4 sind jetzt übernommen (X4c-E12 geändert).

**Kleinpatch KZ-2 (15.11.2026):** `exvis2.klimm.abweichung` (de), ein Satz. Alt: „NFPT sagt: Die Brust berührt die Stange fast, und das Kinn ist über der Stange.“ Neu: „NFPT sagt: Die Brust soll die Stange fast berühren, und das Kinn ist über der Stange.“ Fundstelle: NFPT Q5.M.2: „Your chest should nearly touch the bar and your chin is over the bar.“ (Plan X4c-E23). Englisch unverändert; Bilder unverändert; Text-Prüfsumme „Klimmzug“ in `exvis2.bestand` bewusst neu gesetzt.

## Paket X4c-2: Klimmzug mit Band (16.11.2026)

Datensatz `Klimmzug mit Band`, Texte `exvis2.kband.*`, `abgenommen:false`. Bauplan: `docs/PLAN-EXVIS-2.md`, „X4c-2: Klimmzug mit Band“ (X4c-E26 bis X4c-E42). Wortlaut der Quellen: `BELEGE-X4C-KLIMMZUG.md` (Q1 bis Q5). Quellen des Datensatzes, Index = Zählung in `belege`: [0] NASM „Band Assisted Pull-Up“ (Q2), [1] ACE Fachartikel „4 Moves to Help You Master the Pull-up“, Abschnitt „Assisted Pull-up“ und Einleitung (Q3), [2] ACE Exercise Library „Pull-ups“, Id 191 (Q4), [3] NASM „Pull-Up“ (Q1), [4] NFPT „How To Do Pull-Ups“ (Q5).

**Kennzeichnung:** „Blatt Klimmzug“ heißt: Der Wert ist zeichengleich der Schlüssel `exvis2.klimm.…` (im Blatt „Klimmzug“ abgenommen, 2.10.1); dort steht die Fundstelle in „Paket X4c-1: Klimmzug“. „Neu“ heißt: neuer Satz dieses Blatts, die Fundstelle steht hier.

**Eigene Auslegung 1 (X4c-E26, X4-E3 (2)):** ACE schreibt zum Band: „Perform a standard pull-up and allow the band to help you maintain proper form and raise your head above the bars.“ (Q3.A.3). Dass „standard pull-up“ die Ausführung meint, die ACE (Q4), NASM (Q1) und NFPT (Q5) beschreiben, ist die Auslegung der App: Der Artikel verlinkt nicht auf die Übungsbibliothek (Abruf der Hauptsitzung am 16.11.). Beide Band-Quellen nennen keine Griffart, kein Maß für die Höhe oben mit Kinn oder Brust, keine Atmung und keine gestreckten Arme im Wortlaut. Darum übernimmt das Blatt dafür die Sätze des Blatts „Klimmzug“ und sagt das in `sub` und `abweichung`.
**Eigene Auslegung 2 (X4c-E18, „höher“):** `punkt.5.s` und `tiefe.s` sagen „um das Kinn höher zu bringen“ (nicht „über die Stange“), wie im Blatt „Klimmzug“. Die Warnung verbietet damit etwas mehr als NFPT Q5.M.3 („in an attempt to get your chin over the bar“); die Anleitung selbst endet beim Kinn auf Höhe der Stange.

**Abruf (Bauer, 16.11.2026; WebFetch, Adressen aus der Suche, gezielte Fragen, Stücke unter 120 Zeichen; ganze Seiten habe ich nicht gesehen):** NASM Q2 zweimal, ACE Q3 einmal. Alle Stellen, auf die ein neuer Satz baut, stehen im Wortlaut da; **keine Abweichung zu `BELEGE-X4C-KLIMMZUG.md`**:
- Q2.S1.1 „Hang from a pull-up bar with hands positioned slightly wider than shoulder-width apart.“; Q2.S1.2 „Loop a resistance band around the bar and place your feet or knees on the band to receive assistance.“
- Q2.E.1 Teil: „using resistance bands to reduce loading and support bodyweight“ (Rest des Satzes über 120 Zeichen, nicht gesehen).
- Q2.S2.1 „Engage your core and depress your shoulder blades.“; Q2.S2.2 „Position your body for controlled vertical pulling movement with band support reducing the effective load.“
- Q2.S3.1 „Pull your body upward by retracting your shoulder blades and driving your elbows downward.“; Q2.S3.2 „The band assists by reducing the load, allowing you to complete more repetitions than unassisted pulling.“
- Q2.S4.1 „Lower your body with control to the starting hanging position.“; Q2.S4.2 „Maintain tension in the back muscles and avoid jerky or uncontrolled descent.“
- Q2.F.1 bis F.5 wörtlich wie in BELEGE-X4C-KLIMMZUG („Using bands that are too thick, which reduces challenge …“ bis „Failing to progressively reduce band assistance as strength improves“).
- Q2.Q.1 (erste Frage am Ende): „thicker bands (greater assistance)“ am Anfang der Antwort, „thinner bands as strength improves“ im zweiten Satz. Die Sätze der zweiten und dritten Frage habe ich nicht erneut abgerufen (kein Satz baut darauf; die Zahlen aus der dritten Frage stehen nicht im Blatt).
- „breath“, „chin“, „palms“, „elbows straight“ stehen auf der NASM-Seite nicht („steht nicht auf der Seite“).
- Q3.A.1 bis A.5 wörtlich wie in BELEGE-X4C-KLIMMZUG; Q3.E.1 bis E.3: „pack the shoulders“, „maintain straight arms“, „Maintain this position“ stehen in der Einleitung (nicht im Abschnitt „Assisted Pull-up“).

| Schlüssel (`exvis2.kband.`) | Neu oder Blatt „Klimmzug“ | Fundstelle je Teilaussage |
|---|---|---|
| `sub` | neu | Band als Schlaufe an der Stange, Fuß oder Knie darin: Q2.S1.2, Q3.A.2; Band trägt einen Teil des Körpergewichts: Q2.E.1; „einen normalen Klimmzug ausführen“: Q3.A.3 (Zuordnung, eigene Auslegung 1); Obergriff, Handflächen weg: Blatt Klimmzug (Q4.S1.1, Q5.S.1, Q1.S1.1) |
| `alt` | neu (Bildbeschreibung) | Bild; Handflächen weg und Kinn auf Höhe der Stange wie im Blatt Klimmzug; Band von der Stange zum Fuß: Q2.S1.2, Q3.A.2 |
| `scrub`, `ph.*` (alle `.n`, `.h`, `.b`) | Blatt Klimmzug | Bild |
| `bildnote` | neu | Band als gerade Linie, Fuß im Band, Beine gestreckt: Schema (Bild); „Knie im Band“: Q2.S1.2, Q3.A.2; Dicke des Bandes nicht gezeigt: Q2.F.1; sonst wie im Blatt Klimmzug (Bild) |
| `punkt.1.t`, `punkt.1.s` | neu | Schlaufe um die Stange: Q2.S1.2, Q3.A.1 (ACE: „one end of a super band around the pull-up handles“); ein oder beide Füße, ein oder beide Knie in der unteren Schlaufe: Q3.A.2, Q2.S1.2; Band trägt einen Teil des Körpergewichts: Q2.E.1, Q2.S3.2. Belege [0, 1] |
| `punkt.2.t` | Blatt Klimmzug (`punkt.1.t`) | Q5.S.1 |
| `punkt.2.s` | neu | Griff von oben, Handflächen weg, Daumen, Handgelenk gerade: wörtlich aus dem Blatt Klimmzug (Q4.S1.1, S1.2, S1.4, Q5.S.1); „etwas breiter als schulterbreit“: Q2.S1.1. Belege [0, 2, 4] |
| `punkt.3.t` | Blatt Klimmzug (`punkt.2.t`) | Q4.S1.5 |
| `punkt.3.s` | neu | Schulterblätter zurück und unten, halten: Q4.S1.5, Q3.E.2 (E.3), Q2.S2.1, Q2.S3.1; nicht hochziehen: Q5.W.6, Q1.S4.3; „ohne die Schulter zu beeinträchtigen“: Q4.H.3 (mit „ACE sagt zum Klimmzug“ genannt). Belege [0, 1, 2, 3, 4] |
| `punkt.4.t`, `punkt.4.s` | Blatt Klimmzug (`punkt.3.t`, `.s`) | Q4.S1.3, Q1.S1.2, Q2.S2.1, Q4.S2.3, Q5.T.1, Q1.S4.3 |
| `punkt.5.t`, `punkt.5.s` | Blatt Klimmzug (`punkt.5.t`, `.s`) | Q4.S1.4, Q5.S.3, Q1.S4.3, Q5.M.3; „höher“: eigene Auslegung 2 |
| `ablauf.1.t`, `ablauf.1.s` | neu | Band und Fuß oder Knie: Q2.S1.2, Q3.A.1, Q3.A.2; Obergriff, Daumen: Q4.S1.1, Q4.S1.2; Arme gestreckt hängen: Q5.S.3, Q3.E.2 („maintain straight arms“); Hang: Q2.S1.1. Der Weg in das Band steht nicht im Satz (X4c-E36). Belege [0, 1, 2, 4] |
| `ablauf.2.t`, `.s` | Blatt Klimmzug | Q4.S1.3, S1.4, S1.5, Q1.S1.2, S1.3, Q2.S2.1 |
| `ablauf.3.t`, `.s`, `.a` | Blatt Klimmzug | Q4.S2.1 bis S2.3, Q4.S3.1, Q5.M.1, Q2.S3.1; Atmung nur Q4.S2.1 |
| `ablauf.4.t` | Blatt Klimmzug | |
| `ablauf.4.s` | neu | Halt, langsam und kontrolliert ablassen bis Arme ganz gestreckt: Q4.S3.2, Q5.M.4, Q5.W.1; Schultern, Handgelenke, Rumpf: Q4.S3.3; „ruckartig oder unkontrolliert vermeiden“: Q2.S4.2 (mit „NASM sagt beim Band“ genannt); Hang als Ziel: Q2.S4.1; „je schneller …“: Q5.W.4 (mit „NFPT warnt zum Klimmzug“ genannt). Belege [0, 2, 4] |
| `tiefe.s` | Blatt Klimmzug | Q4.S3.1, Q5.M.3, Q4.S3.2, Q5.W.1, Q1.S4.3; unten zum Band Q2.S4.1 |
| `einst.s` | neu | Schlaufe um die Stange: Q2.S1.2, Q3.A.1; Fuß, Füße, Knie oder Knie je nach Länge und Spannung: Q3.A.2; andere Art Band gibt mehr oder weniger Hilfe: Q3.A.4; dickeres Band mehr Hilfe, nach und nach dünnere: Q2.Q.1; zwei Fehler: Q2.F.1, Q2.F.5. Belege [0, 1] |
| `fehler.1.h`, `.fix` | Blatt Klimmzug | |
| `fehler.1.why` | neu | Schwung als Fehler beim Band: Q2.F.2; „nicht schwingen“: Q4.S2.3, Q1.S4.3, Q5.T.1 (Blatt Klimmzug). Folge („reduces muscle engagement“) nicht im Satz |
| `fehler.2.h`, `.fix` | Blatt Klimmzug | |
| `fehler.2.why` | neu | „nicht den vollen Bewegungsumfang“: Q2.F.3; Ellbogen beim Ablassen: Q1.S4.3; unten ganz gestreckt: Q4.S3.2, Q5.W.1; Verletzung der Ellbogen: Q5.W.2 |
| `fehler.3.h`, `.fix` | Blatt Klimmzug | |
| `fehler.3.why` | neu (Blatt Klimmzug mit „zum Klimmzug“) | Q5.M.3; Korrektur Q4.S1.4 |
| `abbruch.1`, `.2`, `.4` | Blatt Klimmzug | Regel (Plan) |
| `abbruch.3` | neu | Regel (X4c-E37): wie im Blatt Klimmzug, dazu „dein Fuß oder Knie verrutscht im Band“; die Quellen setzen Fuß oder Knie im Band voraus (Q2.S1.2, Q3.A.2), eine Aussage zum Verrutschen steht in keiner Quelle |
| `quelle.1`, `quelle.2` | neu | Name der Quelle |
| `quelle.3` bis `.5`, `quellen.intro` | Blatt Klimmzug (`quelle.1` bis `.3`); `quellen.intro` nach dem Muster, „fünf Quellen“ | |
| `abweichung` | neu | Zuordnung (eigene Auslegung 1); Griff: Q2.S1.1, Q5.S.2, Q1.S1.1; Höhe oben: Q3.A.3, Q4.S3.1, Q1.S2.1, Q5.M.2; Atmung: Q4.S2.1; Fuß oder Knie: Q2.S1.2, Q3.A.2; Kreuzen: Q4.S1.3, Q5.T.2; Einsteigen: keine Quelle; nicht gebaut: Q2.F.1 bis F.4; Wirkung: Q2.F.1 bis F.4 |

**Lesestärke (Dritter liest den deutschen oder englischen Satz stärker oder schwächer als die Quelle; nach der Tabelle gebaut, nicht geändert, für den Nachtrag der Hauptsitzung):**
- `fehler.2.why`: Der Satz verbindet „Am tiefsten Punkt bleiben die Ellbogen gebeugt“ mit NASMs „Not achieving full range of motion“ (Q2.F.3). NASM sagt nicht, an welchem Ende. Ein Leser kann „NASM nennt beim Band als Fehler“ so lesen, als meine NASM das untere Ende. Der Plan (X4c-E33) benennt die Lücke; im Text steht sie nicht.
- `punkt.1.s` und `ablauf.1.s` („Das Band liegt als Schlaufe um die Stange“): NASM Q2.S1.2 „Loop a resistance band around the bar“; ACE Q3.A.1 „Place one end of a super band around the pull-up handles“ (ein Ende, Griffe). Gleiche Richtung; ACE sagt „one end“.
- `punkt.3.s` „Zieh die Schultern beim Hochziehen nicht hoch“: Der Satz steht ausdrücklich nur bei NFPT (Q5.W.6) und NASM (Q1.S4.3), nicht bei den Band-Quellen; Beleg trägt zusammen ([0, 1, 2, 3, 4]).
- `sub` „ACE sagt dazu: einen normalen Klimmzug ausführen“: ACE sagt „Perform a standard pull-up“ (Q3.A.3) im Satz mit dem Band; „einen normalen Klimmzug“ ist die Übersetzung von „a standard pull-up“. Dass das die Ausführung nach Q4, Q1, Q5 meint, ist eigene Auslegung 1.
- `punkt.2.s`: „etwas breiter als schulterbreit“ steht nur für das Band (Q2.S1.1) und ist so gekennzeichnet; für den Obergriff gilt das Blatt Klimmzug.

**Nicht gebaut, weil der Wortlaut es nicht trägt oder das Modell es nicht zeigt:** Fehlbilder „hochgezogene Schultern“, „Hohlkreuz“, „ruckartiges Ablassen“, „zu dickes Band“ (X4c-E33); Griffart und Atmung für das Band (keine Quelle); Einsteigen in das Band (X4c-E36); Wirkung der Fehler (Q2.F.1 bis F.4, X4c-E34); Sätze und Wiederholungen (Q2.Q.3); Markierung zum Ellbogen (höchstens fünf Punkte, Satz in `ablauf.3`).

**Bild (Schema, Maße am Datensatz):** Band als eine gerade Linie von der Stangenachse zur Mitte der Sohle des nahen Schuhs, dazu 24 Einheiten Schlaufe unter der Sohle; Strichstärke 3; Farbe Token `--dv`; Ebene hinter der Figur. Kein Satz hängt an den Maßen. Messwerte: FORTSCHRITT-EXVIS2, Abschnitt „Paket X4c-2“.

### Nachtrag X4c-E43 zu Paket X4c-2 (16.11.2026, nach dem Gegenlesen GB-1 bis GB-8)

**Vermerk:** Die Zeilen der Tabelle oben zu `sub`, `ablauf.1.t`, `ablauf.1.s`, `fehler.2.why`, `einst.s`, `quelle.2` und `abweichung` sind durch diesen Nachtrag ersetzt; die Lesestärke-Punkte zu `fehler.2.why` und `sub` sind erledigt. Es gelten die Sätze unten. Wortlaut der Quellen unverändert (kein neuer Abruf nötig, kein neuer Quellensatz).

| Schlüssel (`exvis2.kband.`) | Änderung | Fundstelle je Teilaussage |
|---|---|---|
| `sub` (GB-2) | „deshalb“ entfällt (stand in keiner Quelle); Satz „Danach richtet sich die App: Griffart, Haltung und Weg stehen hier wie im Blatt „Klimmzug“ (Obergriff). Das ist eine Zuordnung der App, nicht ein Satz einer Quelle.“; en „with it“ entfällt | „einen normalen Klimmzug ausführen“: Q3.A.3 („Perform a standard pull-up“); Zuordnung: eigene Auslegung 1 (X4c-E26) |
| `ablauf.1.t`, `ablauf.1.s` (GB-1) | Titel „Hang und Band“; Satz beschreibt zuerst den Hang am Start, dann Griff, dann das Band; keine Reihenfolge „erst ins Band, dann greifen“ | Hang mit gestreckten Armen: Q5.S.3, Q3.E.2; Griff: Q4.S1.1, Q4.S1.2; Schlaufe, Fuß oder Knie: Q2.S1.2, Q3.A.1, Q3.A.2. Eine Reihenfolge nennt keine Quelle (X4c-E36) |
| `fehler.2.why` (GB-3) | „NASM nennt beim Band als Fehler, nicht den vollen Bewegungsumfang zu erreichen; an welchem Ende, sagt NASM dort nicht.“ Jede Quellenangabe zum Klimmzug trägt „zum Klimmzug“ (en: „About the pull-up“) | Q2.F.3 (kein Ende genannt), Q1.S4.3, Q4.S3.2, Q5.W.1, Q5.W.2 |
| `einst.s` (GB-4) | Satz 4 und 5: „NASM sagt: Nimm zu Beginn dickere Bänder (mehr Hilfe). Nimm nach und nach dünnere Bänder, wenn du stärker wirst.“ | Q2.Q.1: „thicker bands (greater assistance)“ + „initially“ (Satz der FAQ, Hauptsitzung 16.11. 02:20; „thicker bands (greater assistance)“ und „thinner bands as strength improves“ vom Bauer am 16.11. erneut gesehen) |
| `quelle.2` (GB-6) | „(Einleitung und Abschnitt „Assisted Pull-up“)“ | Q3.E.1 bis E.3 stehen in der Einleitung (`punkt.3.s`, `ablauf.1.s`) |
| `abweichung` (GB-6, GB-1, GB-5) | „ACE (Übungsbibliothek), NASM und NFPT“; „ACEs Beschreibung des Klimmzugs in der Übungsbibliothek“; nach „Die Anleitung sagt dazu nichts.“ der Satz „Schritt 1 unter „Ablauf“ beschreibt nur, wie du am Start hängst, nicht den Weg dorthin.“ (en: Step 1 under "Steps"); „Wirkung: … Folgen für Muskelarbeit, Kraftaufbau, Form und Wirksamkeit.“ | Q4 (ACE-Übungsbibliothek, Id 191); Q2.F.1 bis F.4 („reduces muscle engagement“, „limits strength progression“, „compromises form and effectiveness“) |

**Eigene Auslegung 3 (GB-7, X4-E3 (2)):** „Steht das Kinn auf Höhe der Stange, ist der Kopf über der Stange.“ Das ist die Deutung von ACE Q3.A.3 „raise your head above the bars“. Der Satz lässt sich auch so lesen, dass das Kinn über die Stange soll. Die Grenze der App (Kinn auf Höhe der Stange, ACE Q4.S3.1) endet dann früher als ACE beim Band. Es gilt die Grenze, die am frühesten endet (X4c-E8). Kein Textschlüssel ändert sich dadurch.

**Bild (GB-8):** Das untere Ende des Bandes liegt 4 Einheiten vor der Mitte der Sohle (10,5 vor dem Fußgelenk; Sohle von 8 hinter bis 21 vor dem Gelenk), unter der Sohle des nahen Schuhs. Grund: Mit der Mitte der Sohle drang die Mittellinie in Hüfte und Oberschenkel ein (Messung in FORTSCHRITT-EXVIS2, „Nachtrag X4c-E43“). Kein Satz hängt an dem Maß.

## Paket X5a: Hammer Curl (16.11.2026)

Datensatz `Hammer Curl`, Texte `exvis2.hammer.*` (57 Schlüssel je Sprache), `abgenommen:false`. Bauplan: `docs/PLAN-EXVIS-2.md`, „Bauplan X5a: Hammer Curl“ (X5a-E1 bis X5a-E15). Wortlaut der Quellen: `BELEGE-X5A-HAMMER.md` (Q1 bis Q3). Quellen des Datensatzes, Index = Zählung in `belege`: [0] ACE Übungsbibliothek „Hammer Curl“, Id 10 (Q1), [1] NFPT „Hammer Curls“ (Q2), [2] ISSA „12 Biceps Curl Variations to Keep Your Arms Engaged“, Abschnitt „Hammer Curl“ (Q3). Alle drei `org:true`.

**Abruf (Bauer, 16.11.2026; Abruf-Werkzeug, gezielte Fragen, Stücke unter 120 Zeichen; ganze Seiten habe ich nicht gesehen):**
- ACE: Adresse aus der Suche `https://www.acefitness.org/exercise-library-details/2/10/` (ältere Form der Seite; alle zehn Sätze der drei Schritte wörtlich wie Q1.S1.1 bis Q1.S3.2; ein Absatz zu Ellbogen und Handgelenken steht dort nicht). Dazu die Adresse aus BELEGE-X5A-HAMMER `https://www.acefitness.org/resources/everyone/exercise-library/10/hammer-curl/` (wurde vom Abruf angenommen): Q1.S2.3 und Q1.S3.1 wörtlich wie in Q1; Q1.Z.1 und Q1.Z.2 in Stücken: „As some of us show structural differences at the elbow,“ „we may not be able to hold the dumbbells against our sides in the lowered position“ „unless we force a bend at our wrists.“ und „The dumbbell position selected should be one that is most comfortable for you“ „keeps the wrists aligned straight with the forearm.“ („and“ vor „keeps“ stand im Stück nicht; der Satz ist sonst zusammengesetzt wie in Q1.Z.2.) „swing“ und „momentum“ stehen nicht auf der Seite.
- NFPT: Adresse aus der Suche `https://archive25.nfpt.com/?p=9257` (Titel „Hammer Curls“): alle Sätze der Abschnitte Starting Position, Movement, Training Tips, Options und Warning Tips wörtlich wie Q2 (Schreibfehler übernommen). Dazu `https://nfpt.com/hammer-curls/` selbst: Q2.SP.2, Q2.M.2 und Q2.T.3 wörtlich gleich. **Abweichung zu Q2.E:** Der Abschnitt „Emphasis“ ließ sich über die Archivadresse vollständig abrufen: „The primary muscles stressed in this movement are the muscles in the front of your upper arm (brachialis).“ und „The secondary muscles stressed are the muscles in your forearm and the front of your shoulder.“ (in BELEGE-X5A-HAMMER nur die Anfänge). Kein Satz des Blatts baut darauf.
- ISSA: `https://issaonline.com/blog/post/12-biceps-curl-variations-to-keep-your-arms-engaged` (aus der Suche): Überschrift des Abschnitts im Wortlaut **„Hammer Curl“**, Titel des Artikels „12 Biceps Curl Variations to Keep Your Arms Engaged“; die vier Sätze wie Q3.H.1 bis Q3.H.4. `quelle.3` nennt die Überschrift (de und en).
- Sonst **keine Abweichung zu `BELEGE-X5A-HAMMER.md`.**

**Kennzeichnung:** Jede Teilaussage steht mit ihrer Fundstelle (Q-Nummer aus BELEGE-X5A-HAMMER) in der Spalte rechts; sie ist die Spalte „Fundstelle“ der Tabelle X5a-E12. „Bild“ heißt: reine Bildhilfe, keine Aussage. „Regel“: Abbruchkriterium nach der Plan-Regel. Eigene Auslegungen der Hauptsitzung (X4-E3 (2)) stehen in der Zeile des Satzes: (a) „ein Fuß steht vor dem anderen“ erklärt „split stance“; (b) „und“ für das „or“ in Q1.S2.3; (c) die Mehrzahl „Hanteln“, „Schultern“ und „beide“ für „dumbbell(s)“, „shoulder“, „one or both“. Eigene Auslegung des Bauers (Bild, kein Satz): die Schrittweite (30 Einheiten) und der Fuß, der vorn steht (der nahe), sind Schemawerte; `bildnote` und `abweichung` sagen das.

| Schlüssel (`exvis2.hammer.`) | Fundstelle je Teilaussage |
|---|---|
| `sub` | Q1.S1.1, Q1.S2.1, Q1.S2.2, Q2.M.5, Q2.T.4 Eigene Auslegung (c): „Hanteln“, „Schultern“ (Mehrzahl) für „dumbbell(s)“, „shoulder“. |
| `alt` | Bild |
| `scrub` | Bild |
| `bildnote` | Q1.S1.1, Q1.S1.3 |
| `punkt.1.t` | Q1.S1.1, Q1.S2.4 |
| `punkt.1.s` | Q1.S1.1, Q1.S2.4, Q1.S3.1, Q1.Z.1, Q1.Z.2, Q2.SP.1, Q2.M.1, Q3.H.2; Belege [0, 1, 2] |
| `punkt.2.t` | Q2.T.1 |
| `punkt.2.s` | Q2.T.1, Q1.S2.3, Q2.M.2, Q2.T.3; Belege [0, 1] |
| `punkt.3.t` | Q1.S1.3 |
| `punkt.3.s` | Q1.S1.3, Q1.S2.4; Belege [0] |
| `punkt.4.t` | Q1.S1.3, Q1.S2.3 |
| `punkt.4.s` | Q1.S1.3, Q1.S2.3, Q2.SP.2, Q2.W.1, Q2.W.2; Belege [0, 1] |
| `punkt.5.t` | Q1.S1.3, Q2.SP.2 |
| `punkt.5.s` | Q1.S1.3, Q1.S3.2, Q2.SP.2; Belege [0, 1] Eigene Auslegung (a): „Ein Fuß steht vor dem anderen“ erklärt das Fachwort „split stance“ (Erklärung der App, kein Satz der Quelle). |
| `ablauf.1.t` | Bild oder Überschrift, keine Aussage |
| `ablauf.1.s` | Q1.S1.1, Q1.S1.2, Q1.S1.3, Q1.S1.4, Q2.SP.1, Q2.SP.3, Q3.H.2; Belege [0, 1, 2] Eigene Auslegung (c): Mehrzahl „Hanteln“. |
| `ablauf.2.t` | Bild oder Überschrift, keine Aussage |
| `ablauf.2.s` | Q1.S2.1, Q1.S2.3, Q1.S2.4, Q2.M.1, Q2.T.1, Q2.W.1, Q3.H.3; Belege [0, 1, 2] Eigene Auslegung (b): „und“ für das „or“ in Q1.S2.3 (beides wird verlangt; NFPT trägt beides einzeln, Q2.W.1 und Q2.T.1). Eigene Auslegung (c): „beide“, „Hanteln“, „Schultern“ für „one or both“, „dumbbell(s)“, „shoulder“ (das Bild zeigt beide Arme). |
| `ablauf.2.a` | Q1.S2.1 |
| `ablauf.3.t` | Bild oder Überschrift, keine Aussage |
| `ablauf.3.s` | Q1.S3.1, Q1.S3.2, Q2.M.4, Q2.W.3, Q2.W.4, Q2.W.5, Q2.W.6, Q3.H.3; Belege [0, 1, 2] |
| `ablauf.3.a` | Q1.S3.1 |
| `tiefe.h` | Bild oder Überschrift, keine Aussage |
| `tiefe.s` | Q1.S2.1, Q2.M.2, Q1.S3.1, Q2.SP.3, Q2.W.6; Belege [0, 1] Eigene Auslegung (c): Mehrzahl „Hanteln“, „Schultern“. |
| `fehler.1.h` | Bild oder Überschrift, keine Aussage |
| `fehler.1.why` | Q1.S2.3, Q2.T.3; Belege [0, 1] |
| `fehler.1.fix` | Q2.T.1, Q2.M.2 |
| `fehler.2.h` | Bild oder Überschrift, keine Aussage |
| `fehler.2.why` | Q1.S2.3, Q2.W.1, Q2.W.2; Belege [0, 1] |
| `fehler.2.fix` | Q1.S1.3, Q1.S2.3 |
| `abbruch.1` | Regel |
| `abbruch.2` | Regel |
| `abbruch.3` | Regel |
| `abbruch.4` | Regel |
| `rechnung` | Muster `exvis2.lunge.rechnung`; `last` 0,21 (Annahme der Prüfung, keine Empfehlung) |
| `quellen.intro` | Bild oder Überschrift, keine Aussage |
| `quelle.1` | Bild oder Überschrift, keine Aussage |
| `quelle.2` | Bild oder Überschrift, keine Aussage |
| `quelle.3` | Überschrift des Abschnitts im Wortlaut einsetzen, wenn der Abruf sie liefert |
| `abweichung` | Q1.S1.3, Q1.S3.2, Q2.SP.2, Q1.S2.1, Q1.S2.2, Q2.M.5, Q2.T.4, Q1.S3.1, Q2.M.4, Q3.H.3, Q2.SP.3, Q2.W.6, Q1.S2.4, Q3.H.1, Q3.H.4, Q2.M.3, Q2.T.2 |
| `ph.start.n / .h / .b` | Q1.S1.2 |
| `ph.mitte.n / .h / .b` | Q2.T.1 |
| `ph.ende.n / .h / .b` | Q1.S2.1 |
| `ph.auf.n / .h` | Q1.S2.1 |
| `ph.halten.n / .h` | Q1.S2.1 |
| `ph.ab.n / .h` | Q1.S3.1 |
| `ph.oben.n / .h` | Q1.S3.1 |

**Lesestärke (Dritter liest den deutschen oder englischen Satz stärker oder schwächer als die Quelle; nach der Tabelle gebaut, nicht geändert, für das Gegenlesen der Hauptsitzung):**
- `ablauf.2.s`, `sub`: ACE sagt „one or both elbows in unison“ (Q1.S2.1), der deutsche Satz „beide Ellbogen“. Enger als ACE; NFPT beschreibt abwechselnd als Grundform (Q2.M.5). `sub` sagt „Du kannst die Arme auch abwechselnd beugen“, das stellt es richtig.
- `punkt.4.s`, `ablauf.1.s`: „Bauchmuskeln“ für ACEs „abdominal/core muscles“ (Q1.S1.3). „core“ fehlt; ein Leser kann „Bauchmuskeln“ enger lesen.
- `punkt.4.s`, `fehler.2.why`: „Sonst kann es zu einer schweren Verletzung deines Rückens kommen“ für NFPT „Failure to do so can result in serious injury to your back“ (Q2.W.2). „Sonst“ ist die Verbindung für „Failure to do so“; sie steht so in einer einzigen Quelle (NFPT, Q2.W.1 und Q2.W.2 hintereinander). Gleiche Stärke („kann“).
- `ablauf.3.s`: „Du musst die Bewegung die ganze Zeit kontrollieren“ für NFPT Q2.W.4 „during this movement“: der Satz davor (Q2.W.3) handelt vom Senken, so dass NFPT wohl das Senken meint (Auslegung des Bauers). Der deutsche Satz steht im Absatz „Senken“; ein Leser kann ihn auf die ganze Übung beziehen.
- `ablauf.3.s`: „Die Handflächen zeigen weiter zum Körper“ für ACEs „keeping the dumbbell in the neutral position“ (Q1.S3.1). Neutral ist in Q1.S1.1 als Handflächen zum Körper erklärt; die Gleichsetzung im Senken-Satz ist eine Auslegung.
- `punkt.1.s`: „Manche von uns sind am Ellbogen anders gebaut“ für „structural differences at the elbow“ (Q1.Z.1); „anders gebaut“ ist ein Wort der Übersetzung, kein Wort der Quelle.
- `abweichung`, „kontrolliert“: ISSA „with control“ (Q3.H.3). ACE sagt „gently“ (Q1.S3.1). Der Satz nennt beide getrennt.
- `fehler.1.why`: Der erste Satz („Der Ellbogen ist nach vorn gewandert, der Unterarm steht oben senkrecht“) beschreibt das Bild; erst „NFPT sagt: …“ ist Quellensatz (Q2.T.3).

**Nicht gebaut, weil der Wortlaut es nicht trägt:** Schwung (keine der drei Quellen nennt beim Hammer Curl Schwung; gezielte Fragen bei ACE; bei NFPT und ISSA stehen die Wörter nicht in den abgerufenen Abschnitten), Gewichte, Sätze, Wiederholungen, Pause oben (Q2.M.3 ist unklar), Untergriff, Wirkung im Blatt (nur in `abweichung`).

### Nachtrag X5a-E16 zu Paket X5a (16.11.2026)

- **Elf Sätze ersetzt (Tabelle in X5a-E16, de und en zeichengenau):** `punkt.1.s` (GH-3: Q1.Z.1 mit „As“ und „unless we force a bend at our wrists“, Q1.Z.2, Q1.S2.4), `punkt.4.s`, `ablauf.1.s`, `fehler.2.fix` („Bauch- und Rumpfmuskeln“ für „abdominal/core muscles“, Q1.S1.3), `punkt.5.s` (GH-1: „to stabilize your body“ steht nun als Satz von ACE, Q1.S1.3, Q1.S3.2; NFPT Q2.SP.2), `ablauf.3.s` und `tiefe.s` (GH-4: „at any time“, Q2.W.6), `fehler.2.h` und `fehler.2.why` („Zurückgelehnt, Hohlkreuz“; Hohlkreuz: Q1.S2.3, Q2.W.1, Q2.W.2; „aufrecht“ Q1.S2.3; das Zurücklehnen zeigt das Bild), `abbruch.1` (GH-7, Regel), `rechnung` (GH-6, Zusatz keine Empfehlung).
- **GH-2, Erklärung „Ein Fuß steht vor dem anderen“ (eigene Auslegung (a)), gestützt auf ACE Id 199:** Mein Abruf (Adresse aus der Suche, `https://www.acefitness.org/resources/everyone/exercise-library/199/standing-shoulder-extension/`, Titel „Standing Shoulder Extension“) bestätigt den Satz wörtlich: „Stand in a split-stance position with the right leg in front.“ Die Erklärung steht damit nicht in Q1, sondern ist die Auslegung der App, gestützt auf diesen Satz. Id 163 („staggered-stance“) habe ich nicht abgerufen: laut Gegenlesen (Opus), vom Bauer nicht abgerufen.
- **GH-5, zwei eigene Auslegungen zum Bild (X4-E3 (2)):** (d) `bildnote`: Das „deshalb“ (Handflächen zum Körper, also sieht man die Hantel von der Seite der Länge nach) ist eine Folgerung der App über das Bild, kein Satz einer Quelle (Q1.S1.1, Q2.SP.1 nennen nur die Handflächen). (e) Die 90 Grad zwischen Hantelachse und Unterarm sind ein Schemawert des Bildes. Der Text bleibt.
- **Fehlbild 1 und 2 (Bild):** Fehlbild 1 hält den Kopf in Verlängerung (kein zweiter Fehler); Fehlbild 2 hält den Kopf aufrecht (keine Quelle nennt eine Kopfhaltung).

**Kleinpatch X5a-E19 (HC-3):** `punkt.1.s` de: „ACE sagt: Weil manche von uns am Ellbogen anders gebaut sind, können wir die Hanteln unten möglicherweise nicht an den Körperseiten halten, ohne die Handgelenke in eine Beugung zu zwingen.“ (vorher „können sie“). Fundstelle unverändert: Q1.Z.1 („As some of us show structural differences at the elbow, we may not be able to hold the dumbbells against our sides …“, „we“). Englisch unverändert.

## Paket X5b: Kurzhantel Seitheben (16.11.2026)

Datensatz `Kurzhantel Seitheben`, Texte `exvis2.seitheben.*` (56 Schlüssel je Sprache, dazu `exvis2.ui.wert.armhebung`), `abgenommen:false`. Bauplan: `docs/PLAN-EXVIS-2.md`, „Bauplan X5b: Kurzhantel Seitheben“ (X5b-E1 bis X5b-E18). Wortlaut der Quellen: `BELEGE-X5B-SEITHEBEN.md` (Q1 ACE, Q2 NFPT, Q6 ISSA sind die Quellen des Blatts; Q3, Q4, Q5 und Q7 nicht, X5b-E1). Quellen des Datensatzes, Index = Zählung in `belege`: [0] ACE Übungsbibliothek „Lateral Raise“, Id 26 (Q1), [1] NFPT „How to do Side Lateral Dumbbell Raises“ (Q2), [2] ISSA „Building a Workout: Shoulder Exercises for Mass“, Abschnitt „Dumbbell Lateral Raise“ (Q6). Alle drei mit Fachorganisation.

**Abruf (Bauer, 16.11.2026; Abruf-Werkzeug, gezielte Fragen, Stücke unter 120 Zeichen; ganze Seiten habe ich nicht gesehen):**
- ACE: Adresse aus der Suche `https://www.acefitness.org/resources/everyone/exercise-library/26/lateral-raise/` (Treffer mit Suchanhang `?srsltid=…`). Zählung des Werkzeugs: Schritt 1 drei Sätze, Schritt 2 zwei, Schritt 3 fünf, Schritt 4 zwei, Absatz danach ein Satz (wie Q1). Wörtlich bestätigt: Q1.S1.1 (Stück „closed, neutral grip“, „thumbs around the handles“, „palms facing your body“), Q1.S1.2, Q1.S1.3, Q1.S2.1 (Anfang und „depress and retract your scapulae“), Q1.S2.2, Q1.S3.1 bis Q1.S3.5, Q1.S4.1, Q1.S4.2, Q1.Z.1. **Nicht von mir einzeln bestätigt:** „(„bracing“)“ und „maintaining this position throughout the exercise“ (Q1.S2.1; der Text „Halte das die ganze Übung“ baut darauf) und die Worte „towards your starting position“ in Q1.S4.1; sie stehen im Wortlaut von BELEGE-X5B (Abruf der Hauptsitzung).
- NFPT: `https://nfpt.com/how-to-do-side-lateral-dumbbell-raises/`. Zählung: Emphasis 2, Starting Position 4, Movement 3, Training Tips 2, Options 2, Warning Tips 11. Alle 24 Sätze wörtlich wie Q2.E.1 bis Q2.W.11 (Schreibfehler „hand“, „two three seconds“, „point up“ übernommen). Das Werkzeug wies darauf hin, dass Q2.M.3 „two three seconds“ lautet und Q2.W.5 „two to three seconds“.
- ISSA: `https://issaonline.com/blog/post/building-a-workout-shoulder-exercises-for-mass` (aus der Suche; ohne „www“, BELEGE-X5B nennt `…/blogs/nutrition/…`). Wörtlich bestätigt: Q6.1, Q6.2, Q6.3. **Nicht bestätigt:** dass der Abschnitt genau drei Sätze hat (das Werkzeug nannte keine Satzzahl). Auf der Seite steht in „A Sample Shoulder Routine“ eine Satz- und Wiederholungszahl („3 sets of 12 to 15“); sie steht nicht im Blatt.
- Sonst **keine Abweichung zu `BELEGE-X5B-SEITHEBEN.md`.**

**Kennzeichnung:** Jede Teilaussage steht mit ihrer Fundstelle (Q-Nummer aus BELEGE-X5B-SEITHEBEN). „Bild“ heißt: Aussage über das Bild, keine Quellaussage. „Regel“: Abbruchkriterium nach der Plan-Regel. **Auslegung der App** (eigene Auslegungen der Hauptsitzung, X4-E3 (2), X5b-E15, E4, E5, E14) sind an der Stelle genannt: (a) „Ein Fuß steht vor dem anderen“ erklärt „split-stance“ (Erklärung der App, gestützt auf ACE Id 199, siehe BELEGE X5a); (b) „leicht gebeugt“ am Start als Auswahl aus „extended or holding a slight bend“ (Q1.S1.2; X5b-E4); (c) „voraus“ für „ahead of“ in Q1.S3.2 (gelesen als: die Ellbogen führen; NFPT und ISSA sagen „leading“); (d) „Drück … nicht ganz durch“ für „Do not lock“; (e) „Einklemmen“ für „impingement“; (f) die Sätze über das Bild in `bildnote` und `alt` und die Bildsätze in `punkt.4.s`, `punkt.5.s`, `fehler.*.why`; (g) Markierung 4 am Kopf (X5b-E13); (h) Fehlbild 2 als Gegenteil von Anweisungen (X5b-E9). Dazu: (i) `dreh` 90, die Hantel von der Stirnseite, ist eine Folgerung der App über das Bild (X5b-E5; Q1.S1.1, Q2.SP.3 nennen nur die Handflächen zum Körper); (j) Live-Wert `armhebung`: Winkel des Oberarms gegen „hängt nach unten“ (0 Grad hängend, 90 waagerecht); ACE nennt den Bezug der 60 bis 70 Grad nicht, „(nearing shoulder level)“ passt dazu (X5b-E14); (k) die Entscheidung, Q3, Q4, Q5 nicht zu verwenden und bei Widerspruch der vorsichtigeren Angabe zu folgen (X5b-E1, E6, E7).

| Schlüssel (`exvis2.seitheben.`) | Fundstelle je Teilaussage |
|---|---|
| `sub` | Satz 1: Q1.S3.1 („up and out to your sides“), Q1.S3.4 („level with your shoulders and approximately parallel with the floor“). Satz 2 „Das Bild zeigt dich von vorn“: Bild. |
| `alt` | Bild (Auslegung (f)); „Ellbogen leicht gebeugt“ Auslegung (b) |
| `scrub` | Bild |
| `bildnote` | Q1.S1.1 (Griff zum Betrachter: Auslegung (i)), Q1.S3.3 (nicht gezeigt), Q1.S3.5 (Hohlkreuz nicht gezeigt), Q2.SP.2 (Knie); Satz zu Gewicht und Schema: Bild. Auslegung (f). |
| `punkt.1.t` | Q1.S1.1, Q1.S3.5, Q2.W.8 |
| `punkt.1.s` | Satz 1: Q1.S1.1. Satz 2: Q1.S3.5. Satz 3 („ACE sagt: …“): Q1.S3.3. Satz 4 („ACE sagt dazu: …“): Q1.Z.1; Auslegung (e). Satz 5 und 6 („NFPT warnt: …“): Q2.W.8, Q2.W.9. Belege [0, 1] |
| `punkt.2.t` | Q2.M.1, Q2.T.1 (Q6.2) |
| `punkt.2.s` | Satz 1: Q2.SP.4, Q2.M.1, Q6.2; Auslegung (b). Satz 2: Q1.S3.2; Auslegung (c). Satz 3: Q2.T.1 (nur bis „as you raise the dumbbells“). Satz 4: Q2.W.10; Auslegung (d). Belege [0, 1, 2] |
| `punkt.3.t` | Q1.S2.1 |
| `punkt.3.s` | Satz 1: Q1.S2.1. Satz 2 und 3: Q2.W.1, Q2.W.2. Belege [0, 1] |
| `punkt.4.t` | Q1.S2.1, Q1.S2.2, Q1.S3.5 |
| `punkt.4.s` | Satz 1: Q1.S2.1. Satz 2: Q1.S2.2. Satz 3: Q1.S3.5. Satz 4 und 5: Q2.W.3, Q2.W.4. Satz 6 („Ein Hohlkreuz siehst du im Bild von vorn nicht“): Bild, Auslegung (f). Belege [0, 1] |
| `punkt.5.t` | Q1.S1.3, Q2.SP.2 |
| `punkt.5.s` | Satz 1: Q1.S1.3. Satz 2 („Schrittstellung heißt: …“): Auslegung (a). Satz 3: Q2.SP.2. Satz 4 („Das Bild zeigt die Füße nebeneinander“): Bild. Satz 5: Q1.S4.2. Belege [0, 1] |
| `ablauf.1.t` | Überschrift, keine Aussage |
| `ablauf.1.s` | Satz 1: Q1.S1.1, Q2.SP.1, Q2.SP.3. Satz 2: Q1.S1.2; „Ellbogen leicht gebeugt“ Q2.SP.4, Auslegung (b). Satz 3: Q1.S1.3. Satz 4: Q1.S2.1. Satz 5 („Halte das die ganze Übung“): Q1.S2.1 („throughout the exercise“, siehe oben). Satz 6: Q1.S2.2. Belege [0, 1] |
| `ablauf.2.t` | Überschrift, keine Aussage |
| `ablauf.2.s` | Satz 1: Q1.S3.1 (Q2.M.1 „out to the side“, Q6.2 „out to the sides“). Satz 2: Q1.S3.2; Auslegung (c). Satz 3: Q1.S3.3. Satz 4: Q1.S3.4 (Q2.M.1 Ellbogen, Q6.2 „about shoulder height“). Satz 5: Q1.S3.5. Satz 6: Q2.W.1. Belege [0, 1, 2] |
| `ablauf.2.a` | Q1.S3.1 |
| `ablauf.3.t` | Überschrift, keine Aussage |
| `ablauf.3.s` | Satz 1: Q1.S4.1 (Q6.2 „lower under control“). Satz 2: Q1.S4.2 („rotating them slightly downwards“). Satz 3: Q1.S4.2 („Maintain your foot, torso, shoulder and wrist positions“). Satz 4: Q2.W.10; Auslegung (d). Satz 5: Q2.M.3, Q2.W.5 („zwei bis drei“: Q2.M.3 lautet „two three“, Q2.W.5 „two to three“). Satz 6: Q2.W.6. Satz 7: Q2.W.7. Belege [0, 1, 2] |
| `ablauf.3.a` | Q1.S4.1 |
| `tiefe.h` | Überschrift, keine Aussage |
| `tiefe.s` | Satz 1: Q1.S3.4. Satz 2: Q2.M.1. Satz 3: Q1.S4.1, Q2.M.3, Q1.S1.2. Satz 4: Q2.W.10; Auslegung (d). Belege [0, 1] |
| `fehler.1.h` | Überschrift, keine Aussage |
| `fehler.1.why` | Satz 1 („Die Schultern sind hochgezogen“): Bild. Satz 2 und 3: Q2.W.1, Q2.W.2. Belege [0, 1] |
| `fehler.1.fix` | Q1.S2.1 |
| `fehler.2.h` | Überschrift, keine Aussage; **keine Quelle nennt das als Fehler**, Auslegung (h) |
| `fehler.2.why` | Satz 1 („Die Ellbogen sind stark gebeugt …“): Bild, Auslegung (f), (h). Satz 2: Q1.S3.2; Auslegung (c). Satz 3: Q2.M.1 (mit Q2.SP.4). Belege [0, 1] |
| `fehler.2.fix` | Satz 1: Q2.SP.4. Satz 2: Q2.T.1 |
| `abbruch.1` bis `abbruch.4` | Regel (`abbruch.3` nennt die Warnungen des Blatts: Q2.W.1, Q2.W.3, Q2.W.8, Q1.S3.5, Q2.W.5 bis Q2.W.7) |
| `quellen.intro`, `quelle.1` bis `quelle.3` | Überschrift, keine Aussage (`quelle.3` nennt die Überschrift des Abschnitts im Wortlaut) |
| `abweichung` | Handlage oben: Q1.S1.1, Q1.S3.3, Q1.S4.1, Q2.M.2, Q2.W.8. Ellbogen: Q1.S1.2, Q2.SP.4, Q2.W.10, Q6.2; Q1.S4.1 „elbows slightly extended“ (der Satz „der Ausdruck ist unklar“ ist eine Wertung der App). Höhe: Q1.S3.4, Q2.M.1, Q6.2 („Keine der drei Quellen sagt, was über der Schulterhöhe gilt“: Aussage über die Quellen, mit gezielten Fragen und dem Wortlaut geprüft). Stand: Q1.S1.3, Q2.SP.2. Oberkörper: Q1.S3.5, Q2.T.2. Atmung: Q1.S3.1, Q1.S4.1. Tempo: Q1.S3.1, Q1.S4.1, Q2.M.3, Q6.2. Schwung: Q6.3 (Wiedergabe, keine Anweisung). Nicht als Fehlbild gebaut: Q2.W.8, Q2.W.3, Q1.S3.5, Q2.W.10. Fehlbild 2: Auslegung (h). Wirkung: Q2.E.1, Q2.E.2, Q6.1, Q2.T.1, Q2.T.2, Q2.W.11. Varianten: Q2.O.1, Q2.O.2. |
| `ph.start.n / .h / .b` | Q1.S1.2 |
| `ph.mitte.n / .h / .b` | Q1.S3.2 |
| `ph.ende.n / .h / .b` | Q1.S3.4 |
| `ph.auf.n / .h` | Q1.S3.1 |
| `ph.halten.n / .h` | Q1.S3.4 |
| `ph.ab.n / .h` | Q1.S4.1 |
| `ph.oben.n / .h` | Q1.S1.2 |
| `exvis2.ui.wert.armhebung` | Auslegung (j) |

**Lesestärke (Dritter liest den deutschen oder englischen Satz stärker oder schwächer als die Quelle; nach der Tabelle gebaut, nicht geändert, für das Gegenlesen der Hauptsitzung):**
- `ablauf.2.s` (Belege [0, 1, 2]), `tiefe.s`: ISSA sagt „to about shoulder height“ (Q6.2), der Satz „auf Höhe der Schultern“ ohne „etwa“ nur bei „etwa parallel zum Boden“. ISSA stützt ihn schwächer als ACE und NFPT.
- `ablauf.2.s`, `punkt.1.s`: „Wenn deine Arme über 60 bis 70 Grad hinausgehen“: ACE nennt den Bezug des Winkels nicht. Der Live-Wert `armhebung` legt ihn fest (Auslegung (j)); ein Leser kann einen anderen Bezug lesen.
- `punkt.2.s` Satz 2, `ablauf.2.s`, `fehler.2.why`: „voraus“ für „slightly ahead of“ (Auslegung (c)); ein Leser kann es als „vor dem Körper“ lesen.
- `punkt.2.s`, `ablauf.3.s`, `tiefe.s`: „Drück die Ellbogen zu keiner Zeit ganz durch“ für „Do not lock“ (Auslegung (d)); kann stärker gelesen werden („nie ganz gestreckt“) als „lock“.
- `punkt.1.s` Satz 4: „möglicherweise“ und „mögliches Einklemmen“ für „may reduce potential impingement“ (Auslegung (e)); „Einklemmen“ ist enger als der Fachbegriff „impingement“. Die doppelte Vorsicht steht so in der Quelle.
- `ablauf.3.s`: „Halte Stand, Rumpf, Schultern und Handgelenke“ für „Maintain your foot, torso, shoulder and wrist positions“: „foot positions“ heißt „Stand“; ein Leser kann „Stand“ weiter lesen als „Fußstellung“.
- `ablauf.3.s`: „zwei bis drei Sekunden“: Q2.M.3 lautet „two three seconds“ (Schreibfehler der Quelle); Q2.W.5 „two to three seconds“ trägt das „bis“. Der Satz „und senk sie nicht schneller“ ist Q2.W.5.
- `ablauf.1.s`, `ablauf.2.s`, `punkt.2.s`: „Ellbogen leicht gebeugt“ ohne „ACE: gestreckt oder leicht gebeugt“ (Auslegung (b)): enger als ACE; `abweichung` nennt beide.
- `punkt.1.s` und `ablauf.2.s`: ACE „rotate them slightly upwards“ steht als Anweisung; NFPT sagt oben Handflächen zum Boden (Q2.M.2); das Blatt folgt ACE (X5b-E6); `abweichung` nennt den Unterschied. Ein Leser, der NFPT folgt, liest das Gegenteil.
- `fehler.2.why`: Der Satz „Die Ellbogen sind stark gebeugt und bleiben unter der Schulterhöhe; die Hanteln sind höher als die Ellbogen“ beschreibt das Bild; „stark“ ist Auslegung der App (Beugung 63,6 Grad im Bild gegen 12). Die zwei Sätze danach sind Quellensätze, die nicht „Fehler“ sagen; `abweichung` sagt es.
- `fehler.1.why`: Satz 1 beschreibt das Bild; der Schulterhub von 10 Einheiten (rund 1 cm) ist ein Schemawert. Q2.W.1 „as you bring the dumbbells up to shoulder level“ bindet die Warnung an das Heben; das Fehlbild zeigt das Ende.
- ISSA Q6.3 „Light loads and clean form beat heavy swinging“: steht nur in `abweichung` als Wiedergabe; „leichte Lasten“ ist dort wörtlich, keine Empfehlung der App.

**Nicht gebaut, weil der Wortlaut es nicht trägt:** eine Obergrenze über der Schulterhöhe („nicht höher“), Pflichtmaß in Grad oder Zentimetern, Gewichte, Sätze, Wiederholungen, Wirkung im Blatt (nur in `abweichung`), die Daumen-hoch-Variante und der Kabelzug (nur in `abweichung`), Schwung als Anweisung, sitzend oder einarmig.

### Nachtrag X5b-E19 zu Paket X5b (16.11.2026)

- **Abruf (Bauer, 16.11.2026):** (a) ACE „Lateral Raise“, Q1.S2.1: Ende nach „(pull your shoulders down and back)“ ist „maintaining this position throughout the exercise.“ Damit ist der Satz „Halte das die ganze Übung“ (`ablauf.1.s`) und `punkt.3.s` Satz 1 belegt; die offene Stelle aus dem ersten Bau ist geschlossen. (b) ISSA, Abschnitt „Who Should Be Careful“: drei Sätze, Q6.S.1 bis Q6.S.3 (Wortlaut in BELEGE-X5B-SEITHEBEN). Der Satz „Stop any exercise that causes sharp or pinching pain rather than normal muscular fatigue.“ (Q6.S.3) deckt den neuen Satz „Schmerz: ISSA sagt …“ in `abweichung` (de und en).
- **Geänderte Sätze, Fundstellen:** `bildnote` (Q1.S1.1, Q1.S3.3, Q1.S3.5, Q2.SP.2; der Satz über die Unterarme: **Auslegung der App**, die Richtung der Unterarme nach vorn folgt aus dem Schema und steht in keiner Quelle; GS-1). `punkt.5.t`: Q1.S1.3 („Füße etwas breiter als hüftbreit oder Schrittstellung“). `ablauf.3.s` Satz 1: Q1.S4.1 („back towards your starting position“ als „zurück in Richtung Startstellung“); `tiefe.s` bleibt bei „zurück zur Startstellung“ (Q2.M.3 „down to the starting position“). `punkt.3.s`, `fehler.1.why`: Q2.W.2 mit „(Muskel zwischen Nacken und Schulter)“, **Erklärung der App** für „Trapezmuskel“ (kein Satz der Quelle). `quelle.3`: „Blogartikel“ / „blog article“ (die Seite steht bei ISSA unter „blog“). `abweichung`: Handlage oben (Q2.M.2, Q2.W.8, Q1.S3.3, GS-2); Rücken (Q1.S3.5, Q2.W.3, GS-3); „Leichte Lasten und saubere Technik sind besser als schweres Schwingen“ (Q6.3); Wirkung: „Das Bild hebt die Schultern hervor; NFPT nennt die Schultermuskeln als die Muskeln, die diese Bewegung vor allem belastet“ (Fundstelle Q2.E.1; der Satz „Das Bild hebt die Schultern hervor“ ist Aussage über das Bild, **Auslegung der App**); Schmerz: Q6.S.3, „einklemmend“ für „pinching“ ist **Auslegung der App** (Wortwahl nach Gegenlesen und Abnahme; Kleinpatch X5b-E21); „Die Anleitung nennt jeden Schmerz als Grund zum Aufhören“ (Regel, `abbruch.1`).
- **Warum UNMC, MSU Extension und SDSU Extension keine Quellen des Blatts sind (X5b-E1):** UNMC ist eine Textdatei ohne Titel, ihr Träger folgt nur aus der Adresse; MSU Extension und SDSU Extension sind kurze Hochschul-Seiten (zusammen acht Sätze, ohne Atmung und ohne Warnung) und tragen nichts, was ACE und NFPT nicht tragen; wo sie abweichen (Q4.7, Q5.2, Q4.6), folgt das Blatt der vorsichtigeren Angabe von ACE und NFPT.
- **Testgrenze GS-1:** Am Ende liegt die Hantelmitte 0 bis 4 Einheiten unter dem Ellbogen, nie darüber (im Raum); in den 41 richtigen Phasen gilt `G3.Y ≤ E3.Y + 0,01`, beide Seiten.

**Kleinpatch X5b-E21 (SH-2, SH-3):** Quellenzeile `quelle.3` nennt beide Abschnitte des ISSA-Artikels, aus denen das Blatt zitiert: „Dumbbell Lateral Raise“ (Q6.1 bis Q6.3) und „Who Should Be Careful“ (Q6.S.3). `abweichung` de: „einklemmenden“ statt „kneifenden“ Schmerz (Auslegung der App für „pinching“).

## Paket X5c: Trizeps Überkopf Kurzhantel (16.11.2026)

Datensatz `Trizeps Überkopf Kurzhantel`, Texte `exvis2.ueberkopf.*` (58 Schlüssel je Sprache), `abgenommen:false`. Bauplan: `docs/PLAN-EXVIS-2.md`, „Bauplan X5c: Trizeps Überkopf Kurzhantel“ (X5c-E1 bis X5c-E15). Wortlaut der Quellen: `BELEGE-X5C-TRIZEPS-UEBERKOPF.md` und der Kopf des Bauplans (neue Sätze Q3.E.2 bis Q3.E.5, Q3.A.3, Q3.A.4). Quellen des Datensatzes, Index = Zählung in `belege`: [0] ACE Übungsbibliothek „Triceps Extension“, Id 74 (Q1), [1] NFPT „How to do Seated Tricep Extension with Dumbbells“ (Q2), [2] ISSA „5 Best Triceps Exercises for Strength and Muscle Growth“, Abschnitte „#2: Triceps Extension“ und „Tips for Creating a Safe, Effective Triceps Workout“ (Q3), [3] ISSA „10 Best Exercises for Defined Arms, Plus a Workout“, Abschnitt „Tricep Extensions“ (Q4; kein Satz der Anleitung baut allein darauf).

**Abruf (Bauer, 16.11.2026; Abruf-Werkzeug, gezielte Fragen, Stücke unter 120 Zeichen; ganze Seiten habe ich nicht gesehen). Adressen aus der Suche:**
- ACE Id 74: abrufbar über `https://www.acefitness.org/exercise-library-details/2/74/` (Treffer der Suche, Titel „Triceps Extension“). Die in `quellen[0]` stehende Adresse `…/resources/everyone/exercise-library/74/triceps-extension/` kam in meiner Suche nicht vor und ist **nicht abgerufen**; die ältere Adresse (`…/education-and-resources/lifestyle/…`) ebenfalls nicht. Wortlaut bestätigt: Schritt 1 („Stand in a split-stance position holding a dumbbell with both hands“, „wrap both hands around the dumbbell handle“, „Stiffen your torso by contracting your abdominal/core muscles“, „pull your shoulders down and back“, „maintaining this position throughout the exercise“, „Your head and neck should be aligned with your spine“); Schritt 2 („Exhale and slowly press the dumbbell overhead“, „extending your elbows until your arms are vertical to the floor“, „elbows pointing forward, but not completely locked“, „directly over your head“, „palms facing upwards and the dumbbell hanging vertically or angled slightly“, „avoid changing the position of your head, torso, upper arms, wrists and feet“); Schritt 3 („Inhale and allow the weight to slowly bend your elbows“, „without moving your upper arms“, „90 degree bend“, „or until your upper arms begin to move backwards“, „avoid making contact with the back of your head“); Absatz danach („Attempt to keep your upper arms vertical to the floor throughout the exercise and your elbows shoulder-width apart“). „knee“, „knees“, „arch“, „seated“, „swing“: steht nicht auf der Seite. Kleine Abweichung: Q1.S3.4 lautet „the position in your head“ (nicht „of your head“); ohne Folge für die Übersetzung.
- NFPT: `https://nfpt.com/how-to-do-seated-tricep-extension-with-dumbbells/`. Starting Position fünf Sätze (Q2.SP.1 bis SP.5) und Warning Tips wörtlich bestätigt. **Abweichung:** Q2.M.1 lautet „Raise the dumbbell until your arms are straight keeping the dumbbell handle vertical to the floor (your arms are slightly angled back)“ mit Klammer. Q2.W.4 spricht von „the bar“ („Do not lower the bar any faster than two to three seconds“), nicht von der Hantel. „breath“, „knee“, „arch“, „swing“: steht nicht auf der Seite.
- ISSA Q3: `https://www.issaonline.com/blog/post/top-exercises-to-enhance-your-triceps-workout`. Bestätigt: „isolate the triceps brachii“, „several different positions“, „There is a standing tricep extension, a seated dumbbell triceps extension, and a lying triceps extension.“, „generally the same“, „Bend the elbows and lift them so they are roughly in line with the ears.“, „Without moving the upper arm, extend the elbows, lifting the weight toward the ceiling.“, „Be careful to not lock the elbows.“, „(You can also do this exercise using one arm at a time if that is easier.)“, Q3.A.1 bis Q3.A.4 wörtlich. **„knee“ steht auf der Seite, aber nur beim Kickback** („Place the right knee on a bench.“), nicht bei der Streckung über Kopf; „knees“, „breath“, „arch“, „pain“: steht nicht auf der Seite.
- ISSA Q4: `https://issaonline.com/blog/post/10-best-exercises-for-toning-your-arms` (ohne „www“, aus der Suche). Bestätigt: „one single dumbbell or two dumbbells, one in each hand“, „standing straight up with your feet about shoulder-width apart“, „Lift the dumbbell straight overhead and have your arms fully extended“, „keeping your upper arms in place, slowly lower the dumbbell towards the top of your back“, „bending your arms only at the elbow“. **„knees slightly bent“ steht nicht im Abschnitt „Tricep Extensions“**, sondern bei „#2. Kickback Extensions“ („Maintain a neutral spine and keep your knees slightly bent“). „In a seated position“ steht bei „#5. Concentration Curl“, nicht im Abschnitt. Der Abschnitt nennt **keine** Sitzform; die Angabe „im Sitzen (NFPT, ISSA)“ in `abweichung` trägt Q3.E.4 und Q3.E.5, nicht Q4. „straight up and down“ steht dort nicht, nur „standing straight up“.
- ACE Id 199 „Standing Shoulder Extension“: `https://www.acefitness.org/resources/everyone/exercise-library/199/standing-shoulder-extension/` (Treffer der Suche): „Stand in a split-stance position with the right leg in front.“ bestätigt.
- Sonst keine Abweichung zu `BELEGE-X5C-TRIZEPS-UEBERKOPF.md`, soweit gefragt.

**Kennzeichnung:** Jede Teilaussage steht mit ihrer Fundstelle. „Bild“: Aussage über das Bild, keine Quellaussage. „Regel“: Abbruchkriterium nach der Plan-Regel. **Auslegung der App** (eigene Auslegungen der Hauptsitzung, X4-E3 (2), X5c-E12): (a) „Ein Fuß steht vor dem anderen“ erklärt „split-stance“ (Erklärung der App, gestützt auf ACE Id 199); (b) das Bild beginnt mit der Hantel hinter dem Kopf bei 90 Grad (ACE nennt in Schritt 1 keinen Ort der Hantel); (c) von Q2.SP.5 steht nur „Place dumbbell behind your head“ im Blatt; (d) „Hör mit dem Senken auf, wenn …“ in `fehler.1.fix` für „Continue lowering … until … or until …“; (e) „beim Hochdrücken und beim Senken“ fasst Q1.S2.3 und Q1.S3.4 zusammen; (f) „SZ-Stange“ für „EZ Curl Bar“.

| Schlüssel (`exvis2.ueberkopf.`) | Fundstelle je Teilaussage |
|---|---|
| `sub` | Satz 1 (Übung, Hantel in beiden Händen, hinter den Kopf senken, hochdrücken bis senkrecht): Q1.S1.1, Q1.S2.1, Q1.S3.1. Satz 2: Q1.S3.1. Satz 3 („Das Bild zeigt dich von der Seite in Schrittstellung“): Bild, Q1.S1.1. Satz 4: Q2.SP.1. Satz 5: Q3.E.5. |
| `alt` | Bild; „Hantel hängt senkrecht“ nach Q1.S2.2 |
| `scrub` | Bild |
| `bildnote` | Bild; Q1.S1.1, Q1.S2.2 („hanging vertically or angled slightly“); Satz zu Fuß, Schritt und Knien: Aussage über die Quelle (ACE nennt sie nicht, gezielt gefragt); Auslegung (a) |
| `punkt.1.t` | Q1.S1.1 |
| `punkt.1.s` | Sätze 1, 2: Q1.S1.1. Satz 3: Q1.S2.2. Satz 4: Q1.S2.3, Q1.S3.4 („wrists“). Satz 5: Q2.SP.3, Q2.SP.4. Belege [0, 1] |
| `punkt.2.t` | Q1.Z.1, Q1.S2.1 |
| `punkt.2.s` | Satz 1: Q1.Z.1. Satz 2: Q1.S3.1. Satz 3: Q2.T.1. Satz 4: Q1.S2.1. Satz 5 und 6: Q2.W.1, Q2.W.2. Belege [0, 1] |
| `punkt.3.t`, `punkt.3.s` | Q1.S1.2 |
| `punkt.4.t` | Q1.S1.2, Q1.S1.3 |
| `punkt.4.s` | Satz 1: Q1.S1.2. Satz 2: Q1.S1.3. Satz 3: Q1.S2.3, Q1.S3.4. Satz 4: Q1.S3.3. |
| `punkt.5.t` | Q1.S1.1, Q1.S2.3 |
| `punkt.5.s` | Satz 1: Q1.S1.1; Auslegung (a). Satz 2: Q1.S2.3, Q1.S3.4 („Maintain your balance“, „feet“). |
| `ablauf.1.t`, `ablauf.2.t`, `ablauf.3.t`, `tiefe.h`, `fehler.1.h`, `fehler.2.h` | Überschrift, keine Aussage |
| `ablauf.1.s` | Sätze 1 bis 4: Q1.S1.1, Q1.S1.2, Q1.S1.3. Satz 5 („Im Bild beginnt …“): Bild, Auslegung (b). Satz 6: Q2.SP.5, Auslegung (c). Satz 7: Q3.1, Q3.2 („roughly in line with the ears“). Belege [0, 1, 2] |
| `ablauf.2.s` | Satz 1: Q1.S2.1 („slowly“), Q3.3 („extend the elbows“). Satz 2: Q1.S2.1. Satz 3: Q1.S2.2. Satz 4: Q1.S2.3 (Auslegung (e) für die Aufzählung, „Hantel, Handgelenke“ nach Q1.S2.3). Satz 5: Q3.3 („without moving the upper arm“), Q3.3b („not lock“). Belege [0, 2] |
| `ablauf.2.a` | Q1.S2.1 |
| `ablauf.3.s` | Satz 1: Q1.S3.1. Satz 2: Q1.S3.2. Satz 3: Q1.S3.3. Satz 4: Q1.S3.4. Satz 5: Q2.M.3 („Take two to three seconds“), Q2.W.4 (Quelle sagt „bar“). Satz 6: Q2.W.4. Satz 7 („NFPT warnt …“): Q2.W.5. Belege [0, 1] |
| `ablauf.3.a` | Q1.S3.1 |
| `tiefe.s` | Q1.S3.1, Q1.S3.2, Q1.S3.3, Q1.S2.1; das „oder“ bleibt ein „oder“. |
| `fehler.1.why` | Satz 1: Bild. Satz 2 und 3: Q1.S3.1, Q1.S3.2 |
| `fehler.1.fix` | Q1.Z.1, Q1.S3.2; Auslegung (d) |
| `fehler.2.why` | Satz 1: Bild (ACE nennt keine Richtung). Satz 2: Q1.S1.3. Satz 3: Q1.S2.3, Q1.S3.4; Auslegung (e) |
| `fehler.2.fix` | Q1.S1.3 |
| `abbruch.1` bis `abbruch.4` | Regel (`abbruch.3` nennt die Warnungen des Blatts: Q1.Z.1, Q2.W.1, Q1.S2.3, Q2.W.3 bis W.5) |
| `rechnung` | Bild und Rechnung; `last` 0,107 ist eine Annahme der Prüfung, keine Empfehlung |
| `quellen.intro`, `quelle.1` bis `quelle.4` | Überschrift, keine Aussage |
| `abweichung` | Haltung: Q1.S1.1, Q2.SP.1, Q2.SP.2, Q3.E.4, Q3.E.5, Q4.2. Start: Q1.S2.1, Q1.S3.1, Q2.SP.5, Q3.2, Q4.3. Tiefe: Q1.S3.2, Q2.M.3, Q4.3. Oben: Q1.S2.1, Q2.M.1 (Klammer „slightly angled back“), Q4.3, Q2.W.1, Q3.3b. Ellbogen: Q1.Z.1, Q2.T.1, Q3.2. Griff: Q1.S2.2, Q2.SP.3. Atmung: Q1.S2.1, Q1.S3.1. Tempo: Q2.M.3. Varianten: Q3 („one arm“), Q2.O.1, Q4.1, Q2.O.2 (SZ-Stange, Auslegung (f)). Wirkung: Q2.E.1, Q3.E.1, Q3.E.2, Q2.T.2, Q3.A.1 bis Q3.A.4. |
| `ph.start.*`, `ph.oben.*` | Q1.S3.2 |
| `ph.mitte.*` | Q1.Z.1 |
| `ph.ende.*`, `ph.halten.*`, `ph.auf.*` | Q1.S2.1 |
| `ph.ab.*` | Q1.S3.1 |

**Lesestärke (nach der Tabelle gebaut, nicht geändert, für das Gegenlesen der Hauptsitzung):**
- `punkt.2.s` Satz 1, `fehler.1.fix`: „Versuch, die Oberarme … zu halten“ für „Attempt to keep …“. Der deutsche Satz ohne Verb liest sich wie ein Stichwort und ist schwächer als eine Anweisung; ACE sagt „Attempt“ selbst schwach.
- `ablauf.3.s` Satz 5: NFPT sagt in Q2.W.4 „bar“ (Stange), die Tabelle sagt „Hantel“. Ein Leser kann es stärker lesen als die Quelle (sie meint dieselbe Bewegung, spricht aber von der Stange).
- `ablauf.3.s`, `tiefe.s`, `fehler.1.why`: „oder bis die Oberarme beginnen, nach hinten zu wandern“ gibt ACE wieder; ein Leser kann „oder“ als „was zuerst kommt“ lesen (stärker). Der Plan lässt das „oder“ stehen.
- `ablauf.3.s` Satz 3: „Achte darauf, den Hinterkopf nicht zu berühren“ für „Be sure to avoid making contact …“: gleich stark.
- `sub`: „ISSA sagt: Die Schritte im Stehen und im Sitzen sind im Allgemeinen dieselben“ trägt Q3.E.5; der Satz ist schwächer als „das Bild zeigt beides“. Die Sitzform steht nicht im Bild.
- `punkt.2.s`: NFPT „elbows in by your ears“ und ACE „shoulder-width apart“ stehen nebeneinander; ein Leser kann sie als Widerspruch lesen (ACE: Ellbogen schulterbreit, NFPT: bei den Ohren). Der Widerspruch steht in `abweichung`.
- `ablauf.1.s` Satz 7 (ISSA, Q3.2): „ungefähr auf einer Linie mit den Ohren“ gibt „roughly in line with the ears“ wieder; ein Leser kann es stärker als eine Vorgabe lesen, die Seitenansicht kann sie nicht zeigen.
- `bildnote`: „wie die Knie stehen“ hat keine Quelle; die Aussage lautet nur, ACE sage es nicht (geprüft: „knee“, „knees“ stehen bei ACE und NFPT nicht auf der Seite; ISSA Q3 und Q4: nicht für diese Übung).

### Nachtrag X5c-E16 zu Paket X5c (16.11.2026)

Texte neu aus der geänderten Tabelle X5c-E12 gelesen (58 Schlüssel, zehn davon geändert). Wortlaut der Quellen unverändert (Abruf siehe oben). **Auslegungen der App, neu zu (a) bis (f):** (g) „mit der Hantel“ beim Hinterkopf (ACE nennt in Q1.S3.3 keinen Gegenstand; gesenkt wird die Hantel); (h) „sie“ / „it“ für „the bar“ in Q2.W.3 beziehungsweise Q2.W.4 (NFPT schreibt „bar“, gemeint ist dieselbe Bewegung mit der Hantel); (i) englisch „Otherwise, this can result in injury to your elbows.“ für „Failure to do so can result in injury to your elbows.“ (Q2.W.2; das „Failure to do so“ nach einem verneinten Befehl kann als Gegenteil gelesen werden).

| Schlüssel (`exvis2.ueberkopf.`) | Fundstelle der Änderung |
|---|---|
| `bildnote` | „Die Hantel soll senkrecht oder leicht schräg hängen“: Q1.S2.2 („should“ als „soll“). Rest wie oben. |
| `punkt.1.s` (de) | Q1.S2.2 („soll“); sonst wie oben |
| `punkt.2.s` | de „Versuche, …“: Q1.Z.1 („Attempt to keep“). en Satz 6 „Otherwise, this can result in …“: Q2.W.2, Auslegung (i). Sonst wie oben. |
| `punkt.4.s` | „mit der Hantel den Hinterkopf nicht zu berühren“: Q1.S3.3, Auslegung (g) |
| `ablauf.3.s` | „Achte darauf, mit der Hantel den Hinterkopf nicht zu berühren“: Q1.S3.3, Auslegung (g); „senk sie nicht schneller“: Q2.W.4 („bar“), Auslegung (h) |
| `tiefe.s` | „Berühr dabei mit der Hantel den Hinterkopf nicht“ beziehungsweise „between the dumbbell and the back of your head“: Q1.S3.3, Auslegung (g) |
| `fehler.1.why` | Satz 1 „Die Oberarme sind beim Senken nach hinten gewandert; die Ellbogen sind im Bild weiter als 90 Grad gebeugt“: Q1.S3.1 („without moving your upper arms“), zweiter Teil beschreibt das Bild (122 Grad) und behauptet keine Folge. Sätze 2 und 3: Q1.S3.1, Q1.S3.2. Die Tiefe ist nicht mehr als Ursache genannt (kein Satz einer Quelle verbindet beides). |
| `fehler.1.fix` (de) | „Versuche, …“: Q1.Z.1, Q1.S3.2; Auslegung (d) |
| `abbruch.3` | Regel; nennt Rumpf und die Berührung des Hinterkopfs (Q1.S1.2, Q1.S3.3) |
| `abweichung` | „Nur ACE nennt eine Grenze“ nur für Stehen und Sitzen (ISSA Q3 nennt für die liegende Form „lowered to ear level“); „kontrolliert“ nur beim Senken (Q1.S3.1); neuer Satz zur Startstellung (keine Quelle beschreibt in Schritten, wie die Hantel hinkommt; nennt Q2.SP.5, Q3.1, Q3.2); „(NFPT beschreibt die Form, ISSA nennt sie)“: Q2.SP.1, Q3.E.4, Q3.E.5; Satz „weiter, als ACE das Senken beschreibt“ zu Fehlbild 1: Bild gegen Q1.S3.2 |

**Begründung der Haltung (GT-5, X3b-E4):** Sitzend wird gezeigt, wenn zwei Quellen, davon eine Fachorganisation, die sitzende Form beschreiben. Hier beschreibt nur NFPT einen Sitz; ISSA Q3 nennt die sitzende Form nur (Q3.E.4, Q3.E.5). Damit fällt die Übung auch nach X3b-E4 auf stehend (ACE, Q1.S1.1). Welche Form vorsichtiger ist, sagt keine Quelle; das Blatt behauptet es nicht.

**Lesestärke, erledigt durch den Nachtrag:** „Versuch,“ (jetzt „Versuche,“), „Hantel“ statt „bar“ (jetzt gekennzeichnet (h)), „berühren“ ohne Gegenstand (jetzt (g)). **Bleibt:** das „oder“ in `tiefe.s` (X5c-E7).

### Kleinpatch X5c-E19 zu Paket X5c (16.11.2026)

Texte `punkt.1.s` und `punkt.3.s` (de und en) neu aus der Tabelle X5c-E12; `belege` `punkt.3` neu `[0, 2]`.

| Schlüssel (`exvis2.ueberkopf.`) | Fundstelle der Änderung |
|---|---|
| `punkt.1.s` | Der Satz zu den Handgelenken („Ändere die Stellung der Handgelenke beim Hochdrücken und beim Senken nicht.“) steht jetzt vor „ACE sagt für die Stellung oben:“: Q1.S2.3 (Schritt 2) und Q1.S3.4 (Schritt 3), Auslegung (e) (beide Schritte zusammengefasst, wie in `fehler.2.why`). Rest wie oben. |
| `punkt.3.s` | Satz 1 wie oben: Q1.S1.2. Sätze 2 und 3: Q3.A.1 („Some triceps exercises can stress the shoulder joints.“) und Q3.A.2 („So, they may not be advised for clients with shoulder injuries.“). ISSA schreibt das allgemein, ohne eine Übung zu nennen; der Text sagt das so. Wortgleich mit den zwei Sätzen in `abweichung`. „Kunden“ / „clients“ wie bei ISSA. |


## Paket X5d: Trizeps Pushdown (16.11.2026)

Datensatz `Trizeps Pushdown` (gerade Stange), Texte `exvis2.pushdown.*` (56 Schlüssel je Sprache), `abgenommen:false`. Bauplan: `docs/PLAN-EXVIS-2.md`, „Bauplan X5d: Trizeps Pushdown“ (X5d-E1 bis X5d-E16). Wortlaut der Quellen: `BELEGE-X5D-PUSHDOWN.md` (Q1 bis Q4) und der Kopf des Bauplans (Q2.T.4 voll). Quellen des Datensatzes, Index = Zählung in `belege`: [0] ACE Übungsbibliothek „Triceps Pushdowns“, Id 185 (Q1), [1] NFPT „How to do Straight Bar Tricep Pushdowns“ (Q2), [2] ISSA „5 Best Triceps Exercises for Strength and Muscle Growth“, Abschnitte „#4: Triceps Pushdown“ und „Tips for Creating a Safe, Effective Triceps Workout“ (Q4). Die NFPT-Seite zum Seil (Q3) ist keine Quelle dieses Blatts.

**Eigener Abruf (Bauer, 16.11.2026; Abruf-Werkzeug, gezielte Fragen, Stücke unter 120 Zeichen; ganze Seiten habe ich nicht gesehen). Adressen aus der Suche:**
- ACE Id 185 (`https://www.acefitness.org/resources/everyone/exercise-library/185/triceps-pushdowns/`, Suchtreffer; gleiche Adresse wie `quellen[0]`). Zwei Abrufe. Satzzahl laut Werkzeug: Schritt 1 sieben, Schritt 2 zwei, Schritt 3 drei, Schritt 4 drei (mit „Exercise Variation:“); zusammen 15, wie BELEGE-X5D. Wortlaut bestätigt: „Stand facing the cable machine and position the cable attachment at a height above your head.“ (Q1.S1.1); „Attach the handle or rope and grasp it firmly with a full grip (thumbs clasped around the handle or rope).“ (S1.2); „Position your feet hip-width apart or in a staggered-stance (walking) position.“ (S1.3); „Stiffen (“brace”) your abdominal muscles … with a natural arch in your low back,“ und „keeping your torso aligned vertically with the floor and maintaining this position throughout the exercise.“ (S1.4); „Depress and retract your scapulae (pull shoulders back and down)“ (S1.5); „Slowly press the handles / rope down to the starting positon“, „arms postioned firmly by sides and wrists in neutral positon“ (S1.6, Schreibfehler der Seite); „This arm and wrist position should be maintained throughout the exercise.“ (S1.7); „Gently exhale and slowly extend your elbows, pressing the handle / rope down towards the floor.“ (S2.1); „Maintain your torso, shoulder, arm and wrist position throughout the movement“ (S2.2); „Continue pressing the weight with your elbows right next to your side while maintaining a neutral position with your wrists until your elbows become fully extended,“ und „(do not allow them to “lock out” in full extension).“ (S3.1); „Pause momentarily then slowly return to your starting position, allowing your elbows to flex (bend) in a slow, controlled manner“, „moving the handle / rope upwards until your elbows begin to drift forward from the mid-line of your trunk“, „(around upper chest level).“ (S3.2); „Repeat the movement.“ (S3.3); „… performed unilaterally (one arm at a time )“ (S4.1); „While this exercise targets the triceps effectively, proper technique is important to emphasize these muscles.“ (S4.2); „It is important to monitor the forward movement of your elbows as this recruits from your lats (back muscles)“ „and reduces the emphasis on the triceps.“ (S4.3). Auf der ganzen Seite gefragt, Antwort „not on the page“: „inhale“, „lean“, „knees“, „injury“, „swing“, „momentum“ (nur „momentarily“, S3.2); „bar“ nur in der Geräteliste („Pull up bar“, „Barbell“). **Nicht von mir gefragt:** „palms“, „overhand“, „pain“, „bend forward“, „hinge“, „upright“, „seconds“ (stehen nur nach BELEGE-X5D und dem Plan als „steht nicht“).
- NFPT Stange. Adresse aus der Suche: `https://www.nfpt.com/blog/how-to-do-straight-bar-tricep-pushdown`; die Adresse in `quellen[1]` (`https://nfpt.com/how-to-do-straight-bar-tricep-pushdown/`, aus der Suche der Hauptsitzung) habe ich zusätzlich abgerufen (Seitentitel und erster Satz der Warning Tips stimmen). Satzzahl laut Werkzeug: Emphasis 2, Starting Position 3, Movement 3, Training Tips 4, Options 4, Warning Tips 5. Wortlaut bestätigt: Q2.E.1, Q2.E.2; „Grip the bar in the designated position.“ (SP.1); „Stand straight up and down with your arms extended down in front of your thighs.“ (SP.2); „Your wrists should be straight and your elbows at your sides.“ (SP.3); „Take two to three seconds to raise the bar up until your forearms are just past parallel to the floor.“ (M.1); „While keeping your wrists straight, press the handle down toward the floor to the extended position.“ (M.2); „Contact your triceps hard throughout the entire movement.“ (M.3, Schreibfehler der Seite); T.1 bis T.3 wörtlich, T.4 vollständig „As your elbows move away from your body your lats and shoulders will come into play, you will no longer be isolating your triceps.“; Options (O.3 auf der Seite mit Gedankenstrich „Close Grip – Place your hands 1 to 1.5 inches in toward the middle (approximately 45 degrees).“); Warning Tips W.1 bis W.5 wörtlich. Auf der ganzen Seite gefragt, „not on the page“: „feet“, „pulley“, „arch“ (nur als Wort in der Navigation „Trainer Search“, kein Treffer), „exhale“, „forward“, „lean“, „inhale“. **Nicht von mir gefragt:** „knees“, „palms“, „overhand“, „above head“.
- ISSA Q4 (`https://www.issaonline.com/blog/post/top-exercises-to-enhance-your-triceps-workout`, Suchtreffer). Abschnitt „#4: Triceps Pushdown“ zehn Sätze laut Werkzeug (mit Überleitung „To do a triceps pushdown:“). Wortlaut bestätigt: Q4.1, Q4.2, Q4.4 „Stand or sit up straight, holding the rope or bar at chest level.“, Q4.5 „The elbows are close to the sides.“, Q4.6 „Push down while extending the elbows.“, Q4.7 „Again, be careful to not lock them.“, Q4.8, Q4.9; Abschnitt „Tips for Creating a Safe, Effective Triceps Workout“: Q4.A.10 bis Q4.A.13 wörtlich. Im Abschnitt „#4: Triceps Pushdown“ gefragt, „not in the section“: „pulley“, „cable“, „exhale“, „wrist“, „feet“ (die Frage zu „pulley“, „cable“, „exhale“, „wrist“ beantwortete das Werkzeug auch für die ganze Seite mit „nicht auf der Seite“; „feet“ steht auf der Seite nur im Abschnitt „#1: Triceps Dip“). **Nicht von mir gefragt:** „palms“, „overhand“, „grip“, „knee“, „height“, „attachment“, „distance“, „machine“, „head“, „inhale“, „breath“.
- Abweichung gegenüber BELEGE-X5D und Plan: keine im Wortlaut. Zwei Anmerkungen: (1) NFPT O.3 und O.2 haben auf der Seite einen Gedankenstrich („Medium Grip – …“), BELEGE-X5D schreibt einen Doppelpunkt; kein Satz der Anleitung baut darauf. (2) Q1.S4.1 bis S4.3: Das Werkzeug zählte „Exercise Variation:“ als Teil von Satz 1; Schritt 4 hat danach drei Sätze (Plan: einer plus Absatz mit zwei; gleiche Summe).
- Nicht abrufbar / nicht gelesen: keine Sperre. ACE Id 3 und Id 333 (Suchtreffer, andere Beschreibung „Triceps Pressdown“) nicht abgerufen. NASM, NSCA: nicht gesucht (Plan: eine Suche der Vorarbeit ohne Treffer).

**Kennzeichnung:** Jede Teilaussage steht mit ihrer Fundstelle (Zählung Q… wie in BELEGE-X5D). „Bild“: Aussage über das Bild, keine Quellaussage. „Regel“: Abbruchkriterium nach der Plan-Regel. **Auslegung der App** (eigene Auslegungen der Hauptsitzung, X4-E3 (2), X5d-E13; hier an den Stellen gekennzeichnet): (a) „Stange“ / „bar“ für „handle or rope“ und „handle / rope“ in den Sätzen von ACE; (b) „Rolle“ für „cable attachment“ (im Deutschen); (c) „knapp über der Waagerechten“ für „just past parallel to the floor“ und „just above parallel“; (d) das Bild beginnt oben mit den Unterarmen knapp über der Waagerechten (ACE nennt für den Start keine Höhe der Hände; der Satz sagt „im Bild“); (e) „Hör mit dem Zurückführen auf, wenn …“ in `fehler.1.fix` für „until your elbows begin to drift forward“; (f) englisch „Otherwise, this can result in“ für „Failure to do so can result in“ (Lehre GT-2); (g) „sie“ / „it“ für „the bar“ in Q2.W.3; (h) „Schrittstellung (wie beim Gehen)“ für „staggered-stance (walking) position“; (i) „in einer Linie mit der Mitte deines Rumpfs“ für „aligned with the mid-point of your trunk“.

| Schlüssel (`exvis2.pushdown.`) | Fundstelle je Teilaussage |
|---|---|
| `sub` | Satz 1 (Übung, Stange, nach unten drücken, ganz strecken, nicht durchdrücken): Q1.S1.1, Q1.S1.2, Q1.S3.1; Auslegung (a). Satz 2 (langsam zurück nach oben): Q1.S3.2. Satz 3 („Die Ellbogen bleiben an deinen Seiten“): Q2.T.3. Satz 4 („Das Bild zeigt dich von der Seite, die Füße nebeneinander“): Bild; Q1.S1.3 (erste Form). Satz 5: Q1.S1.2 („handle or rope“), Q2 (Titel „Straight Bar“), Q4.1 („rope or bar“). |
| `alt`, `scrub` | Bild; „Rolle über Kopfhöhe“ nach Q1.S1.1, Auslegung (b); „knapp über der Waagerechten“: Auslegung (c) |
| `bildnote` | Sätze 1 bis 7 (Gerät, Stange als Kreis, Griffbreite nicht sichtbar, ferner Arm, 7 Grad, Schema): Bild; Griffbreite: Q2.O.2 bis Q2.O.4 (Aussage, dass das Bild sie nicht zeigt). Satz 8: Q1.S1.3 („hip-width apart or in a staggered-stance“), Bild. Sätze 9 und 10 (Abstand zum Gerät und Knie: keine Quelle sagt etwas): Aussage über die Quellen; ACE und NFPT auf der ganzen Seite gefragt (nur „facing the cable machine“, Q1.S1.1), ISSA im Abschnitt zur Übung; Knie: „knees“ steht bei ACE und NFPT nicht auf der Seite (selbst abgerufen, ACE; NFPT „knees“ nicht von mir gefragt). Satz 11: Bild. |
| `punkt.1.t` | Q1.S1.2, Q1.S1.6 |
| `punkt.1.s` | Sätze 1 und 2: Q1.S1.2 („full grip“, „thumbs clasped“); Auslegung (a). Satz 3: Q1.S1.6 („wrists in neutral positon (i.e., aligned with your forearms)“). Satz 4: Q1.S1.7. Sätze 5 und 6: Q2.SP.3 („Your wrists should be straight“), Q2.M.2. Belege [0, 1] |
| `punkt.2.t` | Q1.S3.1, Q2.T.3 |
| `punkt.2.s` | Satz 1: Q1.S1.6 („elbows … aligned with the mid-point of your trunk, arms postioned firmly by sides“); Auslegung (i). Satz 2: Q1.S3.1 („with your elbows right next to your side“, „fully extended“) („Gewicht“ für „the weight“, wörtlich). Satz 3: Q1.S3.1 („do not allow them to lock out“). Sätze 4 und 5: Q1.S4.3 (ACE nennt in dem Satz auch die Folge, die im Blatt nur in `abweichung` steht). Sätze 6 und 7: Q2.T.3. Sätze 8 bis 10: Q2.W.1, Q2.W.2; Auslegung (f) (englisch). Belege [0, 1] |
| `punkt.3.t` | Q1.S1.5 |
| `punkt.3.s` | Satz 1: Q1.S1.5 („Depress and retract your scapulae (pull shoulders back and down) and attempt to hold this position“). Sätze 2 bis 4: Q4.A.10, Q4.A.11 (ISSA schreibt das allgemein, ohne eine Übung zu nennen; der Text sagt das). „Deshalb“ für „So,“ (Q4.A.11). Belege [0, 2] |
| `punkt.4.t` | Q1.S1.4 |
| `punkt.4.s` | Satz 1: Q1.S1.4 („brace“, „natural arch in your low back“). Satz 2: Q1.S1.4 („aligned vertically with the floor and maintaining this position throughout the exercise“). Sätze 3 und 4: Q2.SP.2 („Stand straight up and down“). Belege [0, 1] |
| `punkt.5.t` | Q1.S1.1, Q1.S1.3 |
| `punkt.5.s` | Satz 1: Q1.S1.1 („Stand facing the cable machine“). Satz 2: Q1.S1.3; Auslegung (h). Beleg [0] |
| `ablauf.1.t`, `ablauf.2.t`, `ablauf.3.t`, `tiefe.h`, `fehler.1.h`, `fehler.2.h` | Überschrift, keine Aussage |
| `ablauf.1.s` | Satz 1: Q1.S1.1; Auslegung (b). Satz 2: Q1.S1.2; Auslegung (a). Satz 3: Q1.S1.3; Auslegung (h). Satz 4: Q1.S1.4, Q1.S1.5. Sätze 5 und 6: Q1.S1.6 („Slowly press the handles / rope down to the starting positon where your elbows are aligned with the mid-point …, arms … firmly by sides and wrists in neutral“); Auslegungen (a), (i). Satz 7: Bild, Auslegung (d). Sätze 8 und 9: Q4.4 („holding the rope or bar at chest level“), Q4.5. Belege [0, 2] |
| `ablauf.2.s` | Satz 1: Q1.S2.1 („slowly extend your elbows, pressing the handle / rope down towards the floor“); Auslegung (a). Satz 2: Q1.S1.7, Q1.S3.1 („elbows right next to your side“, „wrists neutral“). Satz 3: Q1.S3.1. Satz 4: Q1.S2.2. Sätze 5 und 6: Q2.SP.2 („arms extended down in front of your thighs“). Sätze 7 und 8: Q4.7. Belege [0, 1, 2]; Q4.6 („Push down while extending the elbows“) steht in `belege` über [2] |
| `ablauf.2.a` | Q1.S2.1 („Gently exhale“) |
| `ablauf.3.s` | Satz 1: Q1.S3.2 („Pause momentarily then slowly return“). Satz 2: Q1.S3.2 („allowing your elbows to flex (bend) in a slow, controlled manner moving the handle / rope upwards“); Auslegung (a). Sätze 3 und 4: Q2.M.1 („Take two to three seconds to raise the bar up until your forearms are just past parallel to the floor“), Q2.W.3 („Do not raise the bar any faster …“); Auslegungen (c), (g). Satz 5: Q2.T.1. Satz 6: Q2.W.4. Sätze 7 und 8: Q2.W.5. Satz 9: Q1.S3.2 („until your elbows begin to drift forward from the mid-line of your trunk (around upper chest level)“). Satz 10: Bild. Belege [0, 1] |
| `tiefe.s` | Sätze 1 und 2 („Unten“): Q1.S3.1. Satz 4 („Oben“, NFPT): Q2.M.1, Q2.T.1; Auslegung (c). Satz 5 (ACE): Q1.S3.2. Satz 6: Bild. Das Blatt vergleicht ACE und NFPT nicht („höher“, „weiter“ steht nicht da). Belege [0, 1] |
| `einst.s` | Q1.S1.1 („position the cable attachment at a height above your head“), Q1.S1.2 („Attach the handle or rope“); Auslegungen (a), (b). Nur ACE nennt die Höhe der Rolle (NFPT nicht, ISSA im Abschnitt zur Übung nicht); das genügt nach der Plan-Regel (eine Fachorganisation je Aussage). Beleg [0] |
| `fehler.1.why` | Drei Sätze. Satz 1 (Ellbogen vorn, Stange etwa auf Schulterhöhe): Bild. Satz 2 („ACE sagt: Es ist wichtig, auf die Bewegung deiner Ellbogen nach vorn zu achten.“): Q1.S4.3. Satz 3 („NFPT sagt: Halte die Ellbogen …“): Q2.T.3. (Frühere Zählung „Sätze 2 bis 5“ war falsch; die Einleitungen „ACE sagt:“ und „NFPT sagt:“ gehören zu Satz 2 und 3, PS-10.) Belege [0, 1] |
| `fehler.1.fix` | Satz 1: Q1.S3.1, Q2.T.3 (Text „right next to your side“). Satz 2: Q1.S3.2; Auslegung (e) (ACE sagt „until … begin to drift forward“, das Blatt macht daraus eine Anweisung aufzuhören; NFPT nennt dagegen „just past parallel“, siehe `ablauf.3.s`). |
| `fehler.2.why` | Satz 1: Bild (**keine Quelle nennt das Vorbeugen als Fehler**; ACE verlangt den senkrechten Oberkörper und nennt keine Richtung und keine Folge). Satz 2 („Im Bild hängen die Arme senkrecht wie in der Endstellung.“) und Satz 3 („Die Ellbogen sind dabei vor dem Rumpf und nicht mehr an den Seiten.“; seit Kleinpatch X5d-E20, PS-1): **Beschreibung des Bildes, keine Quelle, keine Ursache** („dabei“ verbindet nur, was das Bild zeigt); Bezug nur für „an den Seiten“: Q1.S1.6 („arms postioned firmly by sides“), Q1.S2.2 („Maintain your … arm … position“). Sätze 4 und 5: Q1.S1.4 und Q1.S2.2. Beleg [0] |
| `fehler.2.fix` | Q1.S1.4 |
| `abbruch.1` bis `abbruch.4` | Regel (`abbruch.3` nennt die Warnungen des Blatts: Q1.S3.1, Q2.W.1, Q1.S1.6, Q2.SP.3, Q1.S1.4, Q2.W.3 bis W.5; „Ellbogen … weg vom Körper“: Q2.T.4) |
| `quellen.intro`, `quelle.1` bis `quelle.3` | Überschrift, keine Aussage |
| `abweichung` | Griffstück: Q1.S1.2, Q2 (Titel), Q4.1; Handflächen: ACE und NFPT sagen nichts (Plan, BELEGE-X5D; von mir nicht nachgefragt); Griffbreiten: Q2.O.2, Q2.O.3, Q2.O.4. Rolle: Q1.S1.1; NFPT und ISSA nichts. Stand: Q1.S1.3, Q2.SP.2, Q4.2, Q4.4. Start: Q1.S1.6, Q2.SP.2, Q2.M.1, Q4.4; Bild: Auslegung (d). Weg nach oben: Q2.M.1, Q2.T.1, Q1.S3.2, Q4.8. Unten: Q1.S3.1, Q2.W.1, Q4.7. Atmung: Q1.S2.1 (Einatmen: „inhale“ auf der ganzen ACE-Seite nicht, selbst gefragt). Tempo: Q1.S1.6, Q1.S2.1, Q1.S3.2, Q2.M.1, Q4.8, Q4.9. Oberkörper: Q1.S1.4; Fehlbild 2 ohne Quelle. Varianten: Q1.S4.1, Q4.1, Q4.2, Q3 (nicht Quelle). Nicht als Fehlbild gebaut: Q1.S3.1, Q2.W.1, Q1.S1.6, Q1.S1.5, Q2.W.3 bis W.5. Wirkung: Q1.S4.3, Q2.T.4 (voller Satz), Q2.T.2, Q4.A.10 bis Q4.A.13. NFPT „designated position“: Q2.SP.1. Neu (X5d2-E21): Satz zum Becken („Das Becken steht in diesem Fehlbild außerdem weiter hinten als in der richtigen Stellung.“): Aussage über das Bild (keine Quellaussage); Fehlbild 2: Becken 6,59 Einheiten weiter hinten als in der richtigen Stellung (Hüfte H.x 132,68 gegen 139,27; X5d-E18). |
| `ph.start.*`, `ph.oben.*` | Q2.M.1 (Start „knapp über der Waagerechten“), Q2.T.3; Auslegung (c) |
| `ph.mitte.*` | Q2.T.3 |
| `ph.ende.*` | Q1.S3.1 |
| `ph.auf.*` | Q1.S2.1 |
| `ph.halten.*` | Q1.S3.1, Q1.S3.2 („Pause momentarily“) |
| `ph.ab.*` | Q1.S3.2 |

**Lesestärke (nach der Tabelle gebaut, nicht geändert, für das Gegenlesen der Hauptsitzung; ein Dritter kann die Übersetzung stärker oder schwächer lesen als die Quelle):**
- `ablauf.1.s` Sätze 8 und 9 (ISSA „chest level“): „Halte Seil oder Stange auf Brusthöhe“ kann als Vorgabe für die Hände am Start gelesen werden; das Bild beginnt mit den Händen etwa 25 Einheiten unter der Schulter (Unterarm 10 Grad über der Waagerechten), also tiefer. Das Blatt nennt ISSA als abweichende Angabe (`abweichung`, Start); ein Leser kann es trotzdem als Widerspruch im Blatt sehen.
- `punkt.2.s` Satz 1, `ablauf.1.s` Satz 6 (Auslegung (i)): „in einer Linie mit der Mitte deines Rumpfs“ für „aligned with the mid-point of your trunk“: „mid-point“ kann die Mitte des Rumpfs von vorn nach hinten, der Länge nach oder die seitliche Mittellinie meinen; die Seite erklärt es nicht, ACE schreibt später „mid-line of your trunk“ (Q1.S3.2).
- `tiefe.s`, `ablauf.3.s`, `ph.*` (Auslegung (c)): „knapp über der Waagerechten“ für „just past parallel“: „past“ lässt sich auch als „gerade darüber hinaus“ im Sinn von waagerecht bis leicht darüber lesen; Q2.T.1 („just above parallel“) stützt „über“; die Zahl 10 Grad im Bild ist ein Schemawert.
- `fehler.1.fix` Satz 2 (Auslegung (e)): „Hör mit dem Zurückführen auf, wenn …“ ist eine Anweisung; ACE sagt „until …“ als Beschreibung des Endpunkts. Stärker als die Quelle. Dazu liegt der Endpunkt von NFPT (Bild) tiefer als der von ACE.
- `fehler.2.why`: Das Bild zeigt „Oberkörper nach vorn geneigt“, die Quelle (ACE) sagt „aligned vertically“; ein Leser kann ACE als Quelle dafür lesen, dass Vorbeugen ein genannter Fehler ist (stärker). Der Satz „keine der drei Quellen nennt das Vorbeugen als Fehler“ steht nur in `abweichung`.
- `punkt.3.s` Sätze 2 bis 4: ISSA schreibt „Some triceps exercises …“ allgemein; unter dem Punkt „Schultern“ des Pushdowns kann ein Leser lesen, ISSA nenne den Pushdown als Belastung der Schultergelenke (stärker). „Deshalb“ für „So,“ liest sich kausaler als das englische „So,“.
- `punkt.4.s` Satz 1: „natürliche Wölbung im unteren Rücken“ für „natural arch in your low back“: „Wölbung“ kann als Hohlkreuz gelesen werden (stärker); ACE sagt „natural“. Das Wort „Hohlkreuz“ steht nirgends.
- `ablauf.3.s` Sätze 3 und 4: „Nimm dir zwei bis drei Sekunden, um die Stange zu heben … und heb sie nicht schneller“ (Q2.M.1, Q2.W.3). NFPT meint die Aufwärtsbewegung; für das Herunterdrücken nennt NFPT keine Zeit. Ein Leser kann „heben“ (Auslegung (g), „sie“ für „the bar“) auf die ganze Übung beziehen (stärker). Die Seite schreibt „Do not raise the bar any faster than two to three seconds.“; das „nicht schneller“ ist die gebräuchliche Lesart.
- `sub`/`ablauf.*`/`einst.s` (Auslegung (a)): Die Anleitung sagt überall „Stange“; ACE schreibt „handle or rope“, ein Leser kann die Anleitung dadurch enger lesen (nur Stange), als ACE es sagt. Das steht in `sub` (Satz 5) und `abweichung`.
- `punkt.2.s` Sätze 4 und 5: Der Satz von ACE nennt in der Quelle auch die Folge („as this recruits from your lats … reduces the emphasis on the triceps“); das Blatt lässt sie in der Anleitung weg (keine Wirkung außerhalb von `abweichung`). Ein Leser kann „Es ist wichtig, auf … zu achten“ schwächer lesen als die Quelle, weil das Warum fehlt.
- `bildnote` Sätze 9 und 10: Die Aussage „ACE und NFPT sagen dazu nichts“ ist eine verneinte Aussage über Seiten: ACE (ganze Seite: „knees“ not on the page, selbst gefragt; Abstand zum Gerät: nur „facing the cable machine“), NFPT (ganze Seite: Abstand zum Gerät, laut BELEGE-X5D und Plan; „knees“ von mir nicht gefragt), ISSA (nur im Abschnitt zur Übung).

### Nachtrag X5d-E17 zu Paket X5d (16.11.2026)

Texte neu aus der geänderten Tabelle X5d-E13 gelesen (56 Schlüssel; de 9, en 8 geändert). Wortlaut der Quellen unverändert (Abruf siehe oben). `belege` `ablauf.1` jetzt `[0]` (ISSA-Satz entfallen). Fundstellen der geänderten Schlüssel, sie ersetzen die Zeilen oben:

| Schlüssel (`exvis2.pushdown.`) | Fundstelle je Teilaussage (neu) |
|---|---|
| `sub` (de) | Satz 1 wie oben; „führst die Stange langsam zurück nach oben“: Q1.S3.2 (kein „sie“ mehr, das sich auf die Ellbogen beziehen konnte, GP-4). |
| `bildnote` | Neuer Satz „ACE sagt: die Ellbogen in einer Linie mit der Mitte deines Rumpfs; NFPT sagt: an deinen Seiten“: Q1.S1.6 (Auslegung (i)), Q2.T.3 (GP-6; damit die 7 Grad nicht als Vorgabe gelesen werden). Rest wie oben. |
| `punkt.2.s` (en) | Sätze 9 und 10: Q2.W.1, Q2.W.2; Auslegung (f) neu: „If you lock them out, this can result in injury to your elbows.“ für „Failure to do so can result in injury to your elbows.“ (vorher „Otherwise, this can result in“). |
| `punkt.3.s` (de) | Satz 4: Q4.A.11; „Deshalb sind diese Übungen …“ für „So, they …“ (GP-5). |
| `ablauf.1.s` | Sätze 8 und 9 (ISSA „chest level“, Q4.4, Q4.5) entfallen; die Angabe steht nur in `abweichung` (GP-2). Sätze 1 bis 7 wie oben. Beleg [0]. |
| `ablauf.2.s` | Satz 5 neu: „Bei NFPT ist das die Startstellung: die Arme nach unten gestreckt, vor deinen Oberschenkeln.“ Q2.SP.2 (dort „Starting Position“; GP-7). Rest wie oben. |
| `ablauf.3.s` | Sätze 1 bis 8 wie oben (Q1.S3.2, Q2.M.1, Q2.W.3, Q2.T.1, Q2.W.4, Q2.W.5; Auslegungen (c), (g)). Satz 9 (ACE-Weg nach oben, Q1.S3.2) entfällt als Anweisung. Neu: „Die Anleitung folgt für den Weg nach oben NFPT. ACE und ISSA nennen eine andere Angabe; sie steht unten unter „Quellen und Prüfung“.“: Entscheidung des Blatts (GP-2), Q1.S3.2 und Q4.8 als Verweis. Das Blatt sagt nur, wem es folgt; die Begründung steht nicht darin. |
| `tiefe.s` | „Oben: Heb die Stange, bis die Unterarme knapp über der Waagerechten sind, und achte darauf, dass sie nicht höher kommt als knapp über die Waagerechte (NFPT).“ Q2.M.1, Q2.T.1; Auslegungen (c), (g) (vorher „soll nicht höher kommen“, schwächer als „Be sure that …“). „Das Bild zeigt diese Angabe.“: Bild. „ACE und ISSA nennen eine andere Angabe …“: Verweis, Q1.S3.2, Q4.8. Unten wie oben (Q1.S3.1). |
| `fehler.1.fix` | Satz 1: Q1.S3.1, Q2.T.3. Satz 2 neu: „Führ die Stange nur so weit zurück nach oben, bis die Unterarme knapp über der Waagerechten sind.“ Q2.M.1, Q2.T.1; Auslegungen (e) neu (fasst Q2.M.1 und Q2.T.1 zusammen; vorher „Hör mit dem Zurückführen auf, wenn …“ nach Q1.S3.2) und (c). |
| `abweichung` | Neu: „Die Anleitung folgt NFPT.“ (Weg nach oben); „achte darauf, dass sie nicht höher kommt“ für Q2.T.1; „Deshalb sind diese Übungen …“ (Q4.A.11, GP-5, de). Sonst wie oben. |

**Auslegungen (e) und (f) in der neuen Fassung:** (e) „Führ die Stange nur so weit zurück nach oben, bis …“ in `fehler.1.fix` für Q2.M.1 und Q2.T.1 (fasst beide zusammen); (f) „If you lock them out, this can result in“ für „Failure to do so can result in“ (Lehre GT-2). Alle anderen Auslegungen (a) bis (d), (g) bis (i) unverändert.

**Lesestärke, neu bewertet:** Die Bedenken zu `fehler.1.fix` und `ablauf.1.s` (ISSA „Brusthöhe“) sind mit dem Nachtrag erledigt. Es bleiben: `punkt.3.s` (ISSA allgemein), `punkt.4.s` („natürliche Wölbung“), Auslegungen (a), (c), (i), `ablauf.3.s` (Sekunden nur für das Heben), `punkt.2.s` (ACE-Folge nur in `abweichung`). Neu: `tiefe.s` und `ablauf.3.s` sagen „Die Anleitung folgt … NFPT“; ein Leser kann daraus lesen, ACE und ISSA seien falsch (stärker), das Blatt nennt sie nur „eine andere Angabe“. `fehler.1.fix` Satz 2: „nur so weit … bis“ ist eine Grenze mit Anweisung; Q2.M.1 und Q2.T.1 sind in der Quelle zwei Sätze („raise … until“, „Be sure that the bar does not go higher“); ein Leser kann es als strenger lesen als NFPT.

### Kleinpatch X5d-E20 zu Paket X5d (16.11.2026)

Texte neu aus der geänderten Tabelle X5d-E13 (de 2, en 4 Schlüssel). Wortlaut der Quellen unverändert, kein neuer Abruf. Geändert: `fehler.2.why` (de, en): zwei neue Sätze nach Satz 1, siehe Zeile oben (Bild, keine Quelle); `abweichung` (de, en): neuer Satz nach dem Satz zum Vorbeugen „In diesem Fehlbild hängen die Arme senkrecht; die Ellbogen sind dabei auch vor dem Rumpf.“ / „In this mistake picture the arms hang straight down; the elbows are then also in front of the torso.“ (Bild, keine Quelle); `abweichung` (de): „Sie sind möglicherweise auch für Menschen mit schwachem Trizeps oder schwacher Schulter schwer.“ für Q4.A.12 („They may also be difficult for those with tricep or shoulder weakness.“; vorher „können auch … schwer sein“, stärker als „may“, PS-3); `ablauf.2.s` (en): „In the NFPT description this is the starting position: …“ für Q2.SP.2 (vorher „At NFPT this is …“, PS-2); `bildnote` (en): „… are schematic in the picture“ (PS-4). Auslegungen (a) bis (i) unverändert. **Lesestärke:** `fehler.2.why` Sätze 2 und 3: Ein Leser kann „dabei“ ursächlich lesen (die Ellbogen vorn, weil der Oberkörper vorn ist); der Text nennt keine Ursache und sagt nur, was das Bild zeigt.

### Kleinpatch X5d2-E17 zu Paket X5d (16.11.2026)

Drei Sätze am Blatt „Trizeps Pushdown“ (NPS-1, NPS-2): `fehler.2.fix` (de, en) „Halte den Oberkörper senkrecht zum Boden und die Ellbogen direkt an deiner Seite.“ / „Keep your torso aligned vertically with the floor and your elbows right next to your side.“: Q1.S1.4 („torso aligned vertically with the floor“), Q1.S3.1 („elbows right next to your side“); `belege` `fehler.2` bleibt [0]. `fehler.2.why` (en) und `abweichung` (en): „are then“ entfällt („The elbows are also in front of the torso …“; Bild, keine Quelle, keine Ursache). Wortlaut der Quellen unverändert.

## Paket X5d-2: Trizeps Pushdown Seil (16.11.2026)

Datensatz `Trizeps Pushdown Seil`, Texte `exvis2.pushseil.*` (57 Schlüssel je Sprache, dazu `exvis2.ui.leg.weg.hand`), `abgenommen:true` (seit der Freischaltung `53c7c55`). Bauplan: `docs/PLAN-EXVIS-2.md`, „Bauplan X5d-2: Trizeps Pushdown Seil“ (X5d2-E1 bis E21). Wortlaut der Quellen: `BELEGE-X5D-PUSHDOWN.md` (Q1, Q3, Q4, neu Q6 und Q7). Quellen des Datensatzes, Index = Zählung in `belege`: [0] ACE „Triceps Pushdowns“, Id 185 (Q1), [1] NFPT „How to do Tricep Pushdowns with the Rope“ (Q3), [2] ISSA „5 Best Triceps Exercises …“ (Q4: Abschnitt „#4: Triceps Pushdown“ und „Tips for Creating a Safe, Effective Triceps Workout“), [3] ACE „Triceps Pressdown“, Id 3 (Q6). ACE Id 333 (Q7) ist keine Quelle dieses Blatts.

**Eigener Abruf (Bauer, 16.11.2026; Abruf-Werkzeug, gezielte Fragen, Stücke unter 120 Zeichen; ganze Seiten habe ich nicht gesehen). Adressen aus der Suche, alle gleich `quellen`:**
- ACE Id 185: ein Abruf mit Frage nach der Satzzahl (Schritt 1 sieben, Schritt 2 zwei, Schritt 3 drei, Schritt 4 eins, Absatz danach zwei; zusammen 15) und ein zweiter Abruf mit dem Wortlaut aller 15 Sätze; Q1.S1.1 bis Q1.S4.3 stimmen wörtlich mit BELEGE-X5D überein (Tippfehler „positon“, „postioned“ der Quelle bestätigt).
- NFPT Seil: ein Abruf; Satzzahl Emphasis 2, Starting Position 2, Movement 4, Training Tips 4, Options 2, Warning Tips 5 (19); Q3.E.1 bis Q3.W.5 stimmen wörtlich überein; „bar“ steht in Movement, Training Tips und Warning Tips, „handle“ in Movement, „clubbed end“ in Starting Position, „short head“ in Emphasis.
- ISSA: zwei Abrufe. Einleitung des Abschnitts „#4“ laut Werkzeug **zwei** Sätze (Q4.1, Q4.2; die Überleitung „To do a triceps pushdown:“ (Q4.3 in BELEGE-X5D) hat das Werkzeug nicht gemeldet; kein Satz der Anleitung baut darauf), vier Aufzählungspunkte mit 2, 2, 2 und 1 Satz (Q4.4 bis Q4.10, wörtlich wie BELEGE-X5D); „be careful to not lock them“ (nicht „lock the elbows“). „breath“, „exhale“, „wrist“, „palms“ im Abschnitt nicht; „chest level“ und „rope“ ja. Q4.A.10 bis Q4.A.13 wörtlich wie BELEGE-X5D.
- ACE Id 3: ein Abruf, drei Sätze wörtlich wie Q6 (Hauptsitzung); Felder „Arms“, „Resistance Bands/Cables“, „Beginner“. ACE Id 333: ein Abruf, vier Sätze wörtlich wie Q7.
- **Kein Satz der Tabelle ist vom Wortlaut nicht gedeckt.** Nicht selbst nachgefragt (nur laut Hauptsitzung bzw. BELEGE-X5D): alle Aussagen „steht nicht auf der Seite“ außer den oben genannten, insbesondere „ISSA sagt nichts zum Abstand vom Gerät“ (bildnote) und „ACE und NFPT sagen nichts zum Abstand vom Gerät“, „Handflächen“ (abweichung), „Seil auseinanderziehen“ (abweichung).

**Kennzeichnung:** „Bild“: Aussage über das Bild, keine Quellaussage. „Regel“: Abbruchkriterium nach der Plan-Regel. **Auslegungen der App** (X5d2-E13): (a) „Seil“ / „rope“ für „handle or rope“ und „handle / rope“ (ACE Id 185); (b) „Seil“ / „rope“ für „bar“ (Q3.M.1, Q3.T.1, Q3.W.3) und „handle“ (Q3.M.2); (c) „am verdickten Ende“ für „the clubbed end“; (d) „Rolle“ für „cable attachment“ und „cable pulley“; (e) „knapp über der Waagerechten“ für „just past parallel“ und „just above parallel“; (f) das Bild beginnt oben; (g) „Führ das Seil nur so weit zurück nach oben, bis …“ fasst Q3.M.1 und Q3.T.1 zusammen; (h) „If you lock them out, this can result in“ für „Failure to do so can result in“; (i) **entfällt seit X5d2-E19** („neben den Oberschenkeln“ steht nicht mehr im Blatt außer in der Aussage der `abweichung`, dass keine Quelle sagt, ob die Hände vor oder neben den Oberschenkeln sind); (j) „aufgerichtet“ für „tall“; (k) „Handgelenk“ (Einzahl) für „wrists“ in Q3.M.3; (l) „ausführliche Seite“ und „kurze Seite“ / „detailed page“ und „short page“ sind Namen der App für die zwei Seiten von ACE (seit X5d2-E19 nicht mehr „Seite zum Seil“; so heißt nur noch die Seite von NFPT); (m) „Schrittstellung (wie beim Gehen)“ und „in einer Linie mit der Mitte deines Rumpfs“ wie X5d-E13 (h), (i). **Zusätzlich, vom Bauer gefunden:** (n) in `ablauf.2.s` „ISSA sagt: Achte darauf, die Ellbogen nicht durchzudrücken.“ / „be careful to not lock the elbows“ für Q4.7 „Again, be careful to not lock them.“: „them“ sind die Ellbogen aus Q4.6 („extending the elbows“), „Again“ entfällt (im Plan seit X5d2-E19 geführt; derselbe Satz steht seit 2.16.0 im Blatt „Trizeps Pushdown“).

| Schlüssel (`exvis2.pushseil.`) | Fundstelle je Teilaussage |
|---|---|
| `sub` | Satz 1 (Übung, Seil, nach unten drücken, ganz strecken, nicht durchdrücken): Q1.S1.1, Q1.S1.2, Q1.S3.1, Q6.2; Auslegung (a). Satz 2: Q1.S3.2. Satz 3: Q3.T.3. Satz 4 (Bild von der Seite, Füße nebeneinander): Bild; Q1.S1.3 (erste Form), Q6.1. Satz 5 („ausführliche Seite“ mit „handle or rope“, „kurze Seite“ mit dem Seil): Q1.S1.2, Q6.2; Auslegung (l). Satz 6: Q3 (Titel). Satz 7: Q4.1. |
| `alt`, `scrub` | Bild; „Rolle über Kopfhöhe“: Q1.S1.1, Auslegung (d); Knie leicht gebeugt: Q6.1; „knapp über der Waagerechten“: Auslegung (e); „Hände neben den Oberschenkeln“: Auslegung (i) |
| `bildnote` | Sätze 1 bis 6 (Gerät, ein Strang, Verdickung, zweiter Strang und Arm verdeckt, Abstand der Hände nicht sichtbar, Knick des Strangs Schema): Bild; Verdickung: Q3.SP.1, Auslegung (c). Satz 7 (Oberarm senkrecht): Bild, Q3.M.3. Satz 8 (Hand im Bild vor dem Oberschenkel, gemeint neben): Bild, Auslegung (i). Satz 9 (NFPT, Linie): Q3.M.3, Auslegung (k). Satz 10 (6 Grad, Schema): Bild; Q1.S3.1, Q3.W.1. Satz 11 (Füße; ACE hüftbreit oder Schrittstellung): Q1.S1.3, Q6.1. Satz 12 (Knie, ACE Seite zum Seil): Q6.1. Satz 13 (Abstand vom Gerät, Quellen sagen nichts): Aussage über die Quellen, nicht selbst nachgefragt (Hauptsitzung; bei ACE Id 185 und Id 3 alle Sätze gelesen). Satz 14 (Gewicht): Bild. |
| `punkt.1.t` | Q1.S1.2, Q3.SP.1, Q3.M.2; Auslegung (c) |
| `punkt.1.s` | Satz 1 („fest mit vollem Griff“, „Daumen um das Seil“): Q1.S1.2; Auslegung (a). Satz 2: Q3.SP.1; Auslegung (c). Satz 3 („Greif die Enden fest mit beiden Händen“): Q6.2. Satz 4 (Handgelenke neutral, in einer Linie mit den Unterarmen): Q1.S1.6. Satz 5: Q1.S1.7. Satz 6: Q3.M.2 („wrists should be straight throughout the movement“); Auslegung (b). Belege [0, 1, 3] |
| `punkt.2.t` | Q1.S3.1, Q3.T.3 |
| `punkt.2.s` | Satz 1: Q1.S1.6; Auslegung (m). Satz 2 („mit den Ellbogen direkt an deiner Seite“, „ganz gestreckt“): Q1.S3.1. Satz 3: Q1.S3.1 („do not allow them to lock out“). Sätze 4 und 5: Q1.S4.3 (die Folge aus dem Satz steht nur in `abweichung`). Sätze 6 und 7: Q3.T.3. Sätze 8 bis 10: Q3.W.1, Q3.W.2; Auslegung (h) (englisch; de „Sonst kann es zu einer Verletzung“ für „Failure to do so“). Belege [0, 1] |
| `punkt.3.t`, `punkt.3.s` | Satz 1: Q1.S1.5. Sätze 2 bis 4: Q4.A.10, Q4.A.11 (ISSA allgemein, ohne Übung; „Deshalb“ für „So,“). Belege [0, 2] |
| `punkt.4.t`, `punkt.4.s` | Satz 1: Q1.S1.4 („brace“, „natural arch in your low back“). Satz 2: Q1.S1.4 („aligned vertically … maintaining this position throughout“). Satz 3 (Seite zum Seil: Hüften gerade, Rücken gerade und aufgerichtet): Q6.1; Auslegung (j). Belege [0, 3] |
| `punkt.5.t`, `punkt.5.s` | Satz 1: Q1.S1.1 („Stand facing the cable machine“). Satz 2: Q1.S1.3; Auslegung (m). Satz 3: Q6.1 („feet hip-width apart“, „knees slightly bent“). Belege [0, 3] |
| `ablauf.1.t`, `ablauf.2.t`, `ablauf.3.t`, `tiefe.h`, `fehler.1.h`, `fehler.2.h` | Überschrift, keine Aussage |
| `ablauf.1.s` | Satz 1 (Blick zum Gerät, Rolle über dem Kopf): Q1.S1.1; Auslegung (d). Satz 2 (Seil befestigen, vollen Griff, Hand am verdickten Ende): Q1.S1.2, Q3.SP.1; Auslegungen (a), (c). Satz 3: Q1.S1.3; Auslegung (m); Knie: Q6.1. Satz 4: Q1.S1.4, Q1.S1.5. Satz 5 (langsam nach unten in die Startstellung, Ellbogen, Arme, Handgelenke): Q1.S1.6; Auslegungen (a), (m). Satz 6: Bild; Auslegung (f). Belege [0, 1, 3] |
| `ablauf.2.s` | Satz 1: Q1.S2.1 („slowly extend your elbows, pressing the handle / rope down towards the floor“); Auslegung (a). Satz 2: Q1.S3.1, Q1.S1.6. Satz 3: Q1.S3.1 (Seite 3: Q6.3 „straightening the arms all the way“ ohne den Zusatz; die Anleitung folgt der vorsichtigeren Fassung). Satz 4: Q1.S2.2. Satz 5: Q3.M.3; Auslegung (k). Satz 6: Q4.7; **Auslegung (n)**. Belege [0, 1, 2] |
| `ablauf.2.a` | Q1.S2.1 („Gently exhale“) |
| `ablauf.3.s` | Satz 1 („Halte unten kurz inne“, „Pause momentarily then slowly return“): Q1.S3.2 (das Wort „unten“ steht nicht im Satz; es folgt aus der Reihenfolge, siehe Lesestärke). Satz 2: Q1.S3.2 („moving the handle / rope upwards“); Auslegung (a). Sätze 3 und 4: Q3.M.1 („Take two to three seconds to raise the bar up until your forearms are just past parallel“), Q3.W.3; Auslegungen (b), (e). Satz 5: Q3.T.1. Satz 6: Q3.W.4. Sätze 7 und 8: Q3.W.5. Sätze 9 und 10 (Anleitung folgt NFPT; ACE und ISSA nennen eine andere Angabe): Q1.S3.2, Q4.8 als Verweis. Belege [0, 1] |
| `tiefe.s` | „Unten“: Q1.S3.1, Q3.M.3. „Oben“: Q3.M.1, Q3.T.1; Auslegungen (b), (e), (g). „Das Bild zeigt diese Angaben.“: Bild. Verweis auf ACE und ISSA: Q1.S3.2, Q4.8. Belege [0, 1] |
| `einst.s` | Satz 1: Q1.S1.1 („position the cable attachment at a height above your head“), Q1.S1.2 („Attach the handle or rope“); Auslegungen (a), (d). Satz 2: Q6.2 („Place the cable pulley at the highest position“). Belege [0, 3] |
| `fehler.1.why` | Satz 1 (Ellbogen vorn, Hände etwa auf Schulterhöhe): Bild. Satz 2: Q1.S4.3. Satz 3: Q3.T.3. Belege [0, 1] |
| `fehler.1.fix` | Satz 1: Q1.S3.1, Q3.T.3. Satz 2: Q3.M.1, Q3.T.1; Auslegungen (b), (e), (g) |
| `fehler.2.why` | Satz 1: Bild (**keine Quelle nennt das Vorbeugen als Fehler**). Sätze 2 und 3 („Im Bild hängen die Arme senkrecht“; „Die Ellbogen sind dabei auch vor dem Rumpf“): Bild, keine Quelle, keine Ursache. Sätze 4 bis 6: Q1.S1.4 („ACE sagt: Halte den Oberkörper senkrecht zum Boden …“), Q1.S2.2. Beleg [0] |
| `fehler.2.fix` | Q1.S1.4, Q1.S3.1 |
| `abbruch.1` bis `abbruch.4` | Regel (`abbruch.3` nennt die Warnungen des Blatts: Q1.S3.1, Q3.W.1, Q1.S1.6, Q3.M.2, Q1.S1.4, Q3.W.3 bis W.5) |
| `quellen.intro`, `quelle.1` bis `quelle.4` | Überschrift, keine Aussage |
| `abweichung` | Griffstück: Q1.S1.2, Q6.2, Q3 (Titel), Q4.1; „bar“ dreimal, „handle“ einmal bei NFPT: Q3.M.1, Q3.T.1, Q3.W.3, Q3.M.2. Griff: Q3.SP.1, Q1.S1.2, Q6.2; Handflächen: ACE und NFPT sagen nichts (laut Plan, nicht von mir nachgefragt; ISSA im Abschnitt: selbst gefragt, „palms“ steht nicht da). Seil auseinanderziehen: keine Quelle (Plan; von mir nicht nachgefragt). Rolle: Q1.S1.1, Q6.2. Stand: Q1.S1.3, Q6.1, Q4.4 („Stand or sit up straight“). Rücken: Q1.S1.4, Q6.1. Start: Q1.S1.6, Q6.3, Q3.M.1, Q4.4. Weg nach oben: Q3.M.1, Q3.T.1, Q1.S3.2, Q4.8. Unten: Q1.S3.1, Q6.3, Q3.W.1, Q4.7, Q3.M.3. Atmung: Q1.S2.1 (Einatmen: „inhale“ steht bei ACE Id 3 und Id 185 nicht, laut Hauptsitzung). Tempo: Q1.S3.2, Q3.M.1, Q4.8, Q4.9. Oberkörper: Fehlbild 2 ohne Quelle; Q1.S1.4. Varianten: Q1.S4.1, Q3.O.1, Q3.O.2, Q4.2, Q4.1. Nicht als Fehlbild gebaut: Q1.S3.1, Q3.W.1, Q1.S1.6, Q1.S1.5, Q3.W.3 bis W.5. Wirkung: Q1.S4.3, Q3.T.4, Q3.T.2, Q4.A.10 bis Q4.A.13. Neu (X5d2-E21): Satz zum Becken: Aussage über das Bild (keine Quellaussage); Fehlbild 2: Becken 8,7 Einheiten weiter hinten als in der richtigen Stellung (Hüfte H.x 131,27 gegen 140,00). Zwei Sätze zu den Varianten („NFPT schreibt bei den Varianten …“): Q3.O.1 („This movement can be performed in front of the body as described above or with your arms extended over your head.“) und Q3.O.2 („This movement can also be performed one arm at a time with your hand staying at your side throughout the movement.“), Wortlaut in `BELEGE-X5D-PUSHDOWN.md`; Satz 2 ist gekürzt wiedergegeben („Sie kann auch mit einem Arm ausgeführt werden; die Hand bleibt dabei …“), von mir nicht neu abgerufen. |
| `ph.start.*`, `ph.oben.*` | Q3.M.1, Q3.T.3; Auslegung (e) |
| `ph.mitte.*` | Q3.T.3 |
| `ph.ende.*` | Q1.S3.1, Q3.M.3 |
| `ph.auf.*` | Q1.S2.1 |
| `ph.halten.*` | Q1.S3.1, Q1.S3.2 |
| `ph.ab.*` | Q1.S3.2 |
| `exvis2.ui.leg.weg.hand` | Legende („Weg der Hand“), keine Aussage |

**Lesestärke (ein Dritter kann die Übersetzung stärker oder schwächer lesen als die Quelle; nach der Tabelle gebaut, nicht geändert):**
- `ablauf.2.s` Satz 6 (Auslegung (n)): „die Ellbogen nicht durchzudrücken“ ersetzt „lock them“; „them“ kann in ISSA auch auf die Arme oder den Rumpf zielen; der Bezug auf die Ellbogen folgt aus dem Satz davor.
- `ablauf.3.s` Satz 1, `ph.halten.*`, `abweichung` (Tempo): „unten kurz innehalten“ für „Pause momentarily then slowly return“: „unten“ steht in Q1.S3.2 nicht; ein Leser kann es stärker lesen als die Quelle.
- `tiefe.s`, `ablauf.3.s`, `ph.*` (Auslegung (e)): „knapp über der Waagerechten“ für „just past parallel“: „past“ lässt sich auch als „gerade darüber hinaus“ lesen; Q3.T.1 („just above parallel“) stützt „über“. Die 10 Grad im Bild sind ein Schemawert.
- `ablauf.3.s` Sätze 3 und 4: Sekunden nur für das Heben (Q3.M.1, Q3.W.3); ein Leser kann sie auf die ganze Übung beziehen (stärker). „heb es nicht schneller“ ist die gebräuchliche Lesart von „Do not raise the bar any faster than two to three seconds“.
- `einst.s` Satz 2, `abweichung` (Rolle), Auslegung (d): „höchste Stellung“ (ACE Id 3, „highest position“) und „Höhe über deinem Kopf“ (ACE Id 185) sind zwei Angaben; ein Leser kann sie als Widerspruch lesen, wenn die höchste Stellung der Maschine nicht über dem Kopf liegt; das Blatt zeigt beide und nennt die Rolle „über Kopfhöhe“.
- `punkt.1.s`, `ablauf.1.s`, Auslegung (c): „verdicktes Ende“ für „clubbed end“: „clubbed“ heißt keulenförmig; „verdickt“ ist schwächer als eine Keule, ein Leser kann an einen Knoten denken. `punkt.1.s` Satz 3 „die Enden“ (Q6.2) und „Hand am verdickten Ende“ (Q3.SP.1) sind zwei Seiten; das Blatt benennt beide mit Quelle.
- `punkt.1.s` und `ablauf.*`, Auslegungen (a), (b): „Seil“ für „handle or rope“, „bar“ und „handle“ (NFPT): ein Leser kann die Anleitung enger lesen (nur Seil), als ACE es sagt; `abweichung` nennt es.
- `punkt.2.s` Sätze 1, 2 (Auslegung (m)): „in einer Linie mit der Mitte deines Rumpfs“ für „mid-point of your trunk“ (siehe Lesestärke bei X5d).
- `punkt.3.s` Sätze 2 bis 4: ISSA schreibt allgemein; „Deshalb“ für „So,“ liest sich kausaler. `punkt.4.s` Satz 1: „natürliche Wölbung“ für „natural arch“ kann als Hohlkreuz gelesen werden (stärker); das Wort „Hohlkreuz“ steht nirgends.
- `fehler.2.why` Sätze 4 bis 6: ACE beschreibt „keeping your torso aligned vertically …“ als Teil der Startstellung; das Blatt schreibt „ACE sagt: Halte … senkrecht“ als Anweisung (stärker); Satz 2 und 3 sind Bild, ein Leser kann „dabei auch“ ursächlich lesen.
- `fehler.2.fix`: „und die Ellbogen direkt an deiner Seite“ ist Q1.S3.1 („right next to your side“); die Kombination mit dem Oberkörper ist die App, nicht ACE.
- `sub`, `abweichung`: „Seite zum Seil“ / „kurze Seite“ sind App-Namen (Auslegung (l)); ein Leser kann „ACE sagt auf der Seite zum Seil“ als offizielle Bezeichnung lesen.
- `punkt.2.s` Sätze 4 und 5: Die Folge aus Q1.S4.3 steht nur in `abweichung`; schwächer als die Quelle.
- `bildnote` Satz 13: verneinte Aussage über Seiten; ich habe ACE Id 185 (alle Sätze) und Id 3 (alle Sätze) gelesen, NFPT und ISSA nicht auf „Abstand“ gefragt.

### Nachtrag X5d2-E19 zu Paket X5d-2 (16.11.2026)

Texte neu aus der geänderten Tabelle X5d2-E13 (10 Schlüssel je Sprache: `alt`, `scrub`, `bildnote`, `punkt.1.s`, `punkt.4.s`, `punkt.5.s`, `ablauf.1.s`, `einst.s`, `quelle.4`, `abweichung`; 57 Schlüssel, Zahl unverändert). Wortlaut der Quellen unverändert, kein neuer Abruf. Fundstellen der geänderten Teile (sie ersetzen die Zeilen oben):

| Schlüssel (`exvis2.pushseil.`) | Fundstelle (neu) |
|---|---|
| `alt`, `scrub` | Bild. „Die Hände neben den Oberschenkeln“ entfällt (GS2-1); `alt` en: Strichpunkt zwischen zwei Hauptsätzen (GS2-6). |
| `bildnote` | „Unten liegt die Hand im Bild im Umriss des Oberschenkels.“: Bild. „Das folgt aus dem senkrechten Arm in der Seitenansicht; wo die Hände von vorn gesehen sind, zeigt das Bild nicht.“: Bild, Aussage über das Bild (Q3.M.3 sagt nichts über die Lage von vorn). „Die Knie sind leicht gebeugt (ACE, kurze Seite)“: Q6.1; Auslegung (l). Rest wie oben. |
| `punkt.1.s`, `punkt.4.s`, `punkt.5.s`, `einst.s`, `quelle.4` | „ACE sagt auf der kurzen Seite: …“ statt „auf der Seite zum Seil“ (GS2-3): Q6.2, Q6.1, Q6.1, Q6.2; Auslegung (l). Fundstellen sonst wie oben. |
| `ablauf.1.s` | „Stell die Füße hüftbreit auseinander oder in Schrittstellung.“: Q1.S1.3. Neuer eigener Satz „ACE sagt auf der kurzen Seite: die Füße hüftbreit auseinander, die Knie leicht gebeugt.“: Q6.1 (die Knie hängen nicht mehr an der Schrittstellung, GS2-4). Rest wie oben. |
| `abweichung` | Neu: „und keine sagt, es zu lassen“ (Seil auseinanderziehen) und zwei Sätze zur früheren Darstellung der App (GS2-2): Aussage über Quellen (von mir an ACE Id 185, ACE Id 3 und NFPT Seil über alle Sätze, an ISSA im Abschnitt gelesen: kein Satz dazu) und über die App (`src/data/exvis.js`, `MAP["Trizeps Pushdown Seil"]`, Feld `n`). „Das Bild zeigt die Arme unten senkrecht.“: Bild. „Ob die Hände unten vor oder neben den Oberschenkeln sind, sagt keine der vier Quellen“: „thigh“ steht in keinem von mir gelesenen Satz von ACE Id 185, ACE Id 3, NFPT Seil und im ISSA-Abschnitt (gelesene Sätze, keine Wortsuche über ganze Seiten). „keine der vier Quellen nennt das Vorbeugen als Fehler“ mit Ortsangabe (GS2-5). |

**Lesestärke, neu:** `bildnote` (de): „wo die Hände von vorn gesehen sind, zeigt das Bild nicht“ ist grammatisch knapp und kann als „zeigt nicht, wo die Hände sind“ gelesen werden; gemeint ist die Ansicht von vorn (en klarer). `abweichung`: „keine sagt, es zu lassen“ / „none says to avoid it“ ist eine zweite verneinte Aussage über Quellen; von mir an allen Sätzen von ACE Id 185, ACE Id 3 und NFPT Seil und an den Punkten von ISSA gelesen, nicht an ganzen Seiten.

## Paket X6a: Beinstrecker (19.11.2026, Branch feature/exvis-x6; Vorschau, nicht freigegeben)

Quellen (alle `org:true`): [0] NFPT „How To Do Leg Extensions“ (Gastbeitrag, 11.08.2025), [1] Mayo Clinic „Video: Knee extension with weight machine“ (21.11.2025), [2] ISSA „Top Exercises for Stronger Legs, Plus a 20-Minute Workout“ (05.02.2024), Abschnitt „5C Leg Extension“. Der Bauer rief alle drei am 19.11. selbst ab (Abruf-Werkzeug, Satz für Satz): NFPT 23 Sätze, Mayo 19 Sätze (der Satz „Remember, …“ in zwei Stücken, also 20 Stücke wie im Plan), ISSA 7 Sätze; Wortlaut deckt sich mit Plan und BELEGE-X6A-BEINSTRECKER (Schreibfehler „keens“, „tow“ wie auf der Seite). Kein Satz der Tabelle ist ungedeckt.

Auslegungen und Lesestärke (Übersetzung gegen Quelle):
- „Rücken an der Lehne“ für NFPT „back against the seat“ (Lehne ist eine Ergänzung); „Hohlkreuz“ für „arch your back“ (genauer: den Rücken wölben).
- „Vorderseite der Knöchel“ für Mayo „tops of your ankles“ (wörtlich „Oberseite“; gemeint ist die Seite zum Polster).
- „nicht durchdrücken“ für „do not lock“; „fast gerade“ für „nearly straight“ (Mayo); NFPT „straight“ und ISSA „fully extended“ stehen daneben.
- `tiefe.s`, letzter Satz: „Bei manchen Maschinen lässt sich das Polster … einstellen“ verbindet NFPT O.1 („Some leg extension machines have adjustments“) und O.2 („The leg pad can be adjusted to limit the range of motion you might have due to an injury or surgery“); „vielleicht hast“ gibt „might have“ wieder.
- Bild: 10 Grad Kniebeugung oben und 90 unten sind Schemawerte (E5); am Start zeigen die Zehen im Bild nach vorn (Fuß im rechten Winkel zum Schienbein), erst oben nach oben: `bildnote` „die Zehen zeigen nach oben“ gilt für die gestreckte Stellung.

## Paket X6b: Beinbeuger liegend (22.11.2026, Branch feature/exvis-x6b; freigegeben mit der Abnahme 596f45e)

Quellen (alle `org:true`): [0] ACE „Lying Hamstrings Curl“ (Übungsbibliothek, Id 153), [1] NASM „Lying Leg Curl“ (Übungsbibliothek), [2] Mayo Clinic „Video: Lying hamstring curl with weight machine“ (21.11.2025), [3] ISSA „5 Leg Curl Variations and 9 Alternatives for a Strong Lower Body“ (05.02.2024; Abschnitt „Lying leg curl“, der allgemeine Absatz davor und „Reasons Someone May Want a Leg Curl Alternative“), [4] NFPT „How To Do Lying Leg Curls“ (Gastbeitrag, 11.08.2025). Wortlaut der Sätze (Q1 bis Q5): `docs/design-2.0/BELEGE-X6B-BEINBEUGER.md` und Plan „Bauplan X6b“. Abruf durch Planer (21.11.), Bauer (22.11.) und Abnahme (22.11.). NSCA: keine Anleitung gefunden, nicht Quelle.

Auslegungen und Lesestärke (Übersetzung gegen Quelle):
- Polster: Fünf Angaben, ein Widerspruch (ACE „lower 1/3 … avoiding contact with the pads at, or just above the heel“; NASM, Mayo „just above your ankles“; NFPT „against the Achilles tendon“; ISSA „between the heel and calf“). Die Achillessehne liegt knapp über der Ferse, dort rät ACE vom Kontakt ab (GL-2); das Blatt sagt es in Punkt 2 und `abweichung`. Das Bild zeigt das Polster im unteren Drittel, über dem Knöchel, frei vom Schuh.
- Atmung: ACE „Slowly exhale“ beim Beugen (Q1.5) gegen ISSA im allgemeinen Absatz (beim Beugen ein, beim Zurückführen aus); beide stehen in `ablauf.2.a`, ohne Entscheidung.
- Unten: ISSA „Straighten your legs completely between lifts“ (Q4.4) gegen NASM „just short of full extension“ (Q2.8); keine Angabe ist die vorsichtigere, gewählt ist NASM (passt zu Q2.7 und Fehlbild 2, GL-8).
- Oben: keine Obergrenze in den Quellen; Mayo begrenzt über „pelvis or spine“ (Q3.7, „Becken oder Wirbelsäule“ einheitlich, GL-9); ACE „more than 90 degrees“ (Q1.7) und NFPT „at least 90 degrees“ (Q5.M.1) stehen als deren Angabe. Das Bild zeigt 100 Grad als Schema.
- „Knie ragen knapp über die Kante der Auflage hinaus“ für NFPT „just off the edge of the pad“ (GL-5).
- Griffe: ACE „to stabilize your upper extremity“ (Abnahme 22.11.), „Arme“ folgt der Quelle (GL-6, BB-3).
- ACE „use a lighter resistance if you are unable to control movement in the low back“ (Q1.12): Technikbedingung, kein Lastvorschlag; Technikverlust bleibt Abbruchkriterium (GL-7).
- ISSA Q4.X.1 bis X.3 (straffe hintere Oberschenkelmuskeln, Zerrung): Abschnitt „Reasons Someone May Want a Leg Curl Alternative“, nicht der Abschnitt zur liegenden Variante (GL-1).
- Bild: Kniebeugung 10 Grad unten (NASM „just short of full extension“, Schema) und 100 Grad oben (Schema, kein Ziel); Fuß im rechten Winkel zum Unterschenkel als Schema für „Zehen nicht strecken“ (nur NFPT); Fehlbild 3 „Polster an der Ferse“ stützt sich nur auf ACE, das Polster ist darin als Schema vor den Schuh gezeichnet und deckt die Ferse teilweise zu (BB-2); Fehlbild 4 (Nacken, n = −40) nur Mayo.

## Paket X6c: Beinpresse (22.11.2026, Branch feature/exvis-x6c; freigegeben mit der Abnahme cda57da)

Quellen: [0] ACE „Seated Leg Press“ (Übungsbibliothek, Id 154), [1] Mayo Clinic „Video: Seated leg press with weight machine“ (21.11.2025), [2] NASM „Leg Press“, [3] UMass Memorial Health „Leg and Knee Exercises: Leg Press“ (Inhalt von WebMD Ignite, kein Verfasser; **`org:false`** nach GL-5, AS-E8 schließt Gesundheitsportale aus; die Nennung mit Namen im Text bleibt), [4] ISSA „Leg Press Exercise Guide, Plus Common Mistakes“ (05.02.2024), [5] NFPT „How To Do Leg Presses“ (11.08.2025, geändert 23.12.2025). Wortlaut je Satz: `BELEGE-X6C-BEINPRESSE.md` und Bauplan X6c; am 22.11. in der Abnahme mit dem Abruf-Werkzeug erneut abgerufen (Stücke bis 125 Zeichen; ganze Seiten nicht gesehen, UMass nur als Zeichenketten).

Auslegungen und Lesestärke:
- Bauart: ACE und Mayo Clinic nennen die Beinpresse im Sitzen ausdrücklich; NASM, UMass, NFPT nennen keine Bauart; ISSA: „No matter the angle of the leg press, the technique remains the same for all leg presses“ (Q5.N1). Das Blatt zeigt nur die sitzende Bauart und gibt ISSA mit Namen wieder; die 45-Grad-Variante folgt als X6c-2.
- Tiefe: fünf Angaben, offener Widerspruch (Mayo/NASM etwa 90 Grad als Grenze, UMass „as far as comfortable“, ISSA Platte ganz absenken, NFPT Schienbein parallel zum Boden); gewählt ist die vorsichtigere (Mayo, NASM). NFPT-Angabe wird nicht auf das Bild im Sitzen übertragen (GL-8).
- `fehler.3.why` (BP-2): ISSA Q5.N11 bis N13: Wer die Platte zu weit senkt, bei dem heben sich Gesäß und unterer Rücken meist vom Polster ab. Das Blatt sagt es in dieser Richtung; die Rundung des Rückens ist im Bild nicht erkennbar und steht nur als Zitat (ACE, ISSA) im Text. NFPT W.1 schreibt „hips raise up off the floor“ (wohl für Sitz); der Text „dass die Hüfte abhebt“ trägt.
- Fußbreite, Zehen, Fußhöhe: Widersprüche der Quellen, das Blatt entscheidet nicht (Bild: Schemawert).
- Atmung: ACE und ISSA sagen beim Wegdrücken ausatmen, nur ISSA beim Senken einatmen; beides mit Namen.
- `punkt.5.s` (BP-5): „neben dem Sitz“ steht nur bei ISSA; Mayo Clinic sagt „grasp the handles“; die gemeinsame Klammer ist vertretbar.
- Bild: Kniebeugung 90 Grad unten und 10 Grad oben (Schema), Rumpf 40 Grad zurückgelehnt, Platte 10 Grad geneigt; Fehlbild 1 (0 Grad) unterscheidet sich vom Ende-Bild um 3,6 Einheiten am Knie (BP-4, bleibt).


## X6c-2: Beinpresse, zweite Bauart „schräg 45 Grad“ (22.11.2026)

Freigeschaltet mit der Abnahme 09cf0e7 (Opus, 22.11.2026, `docs/TESTREPORT.md`). Belege: unverändert die des Datensatzes „Beinpresse“; die zusätzlich abgerufenen Stellen (ISSA Q5.N1, Q5.13, Q5.14, Fehler 4; NFPT; NASM; UMass-Alternativtext) stehen in `BELEGE-X6C-BEINPRESSE.md`, Abschnitt „X6c-2“. Ohne Quelle bleiben: Sichern des Gewichts an der schrägen Maschine, Fußstellung auf der schrägen Platte, Neigung von Schiene (45 Grad), Lehne (35 Grad) und Platte (Schemawerte).


## Paket X6d-3: Glute Kickback, Blätter „Kabelzug“ und „Maschine“ (22.11.2026, Branch feature/exvis-x6d3; freigegeben mit der Abnahme 2b6f702)

Datensätze: „Glute Kickback“ (Kabelzug; Quellen [0] ISSA, [1] UNMC Center for Healthy Living, [2] CSUN Student Recreation Center, alle `org:true`) und „Glute Kickback|maschine“ (Maschine mit Fußplatte; Quellen [0] CSUN `org:true`, [1] Life Fitness, [2] Cybex, beide Hersteller `org:false`). Wortlaut aller Sätze: `BELEGE-X6D-GLUTE-KICKBACK.md`, Abschnitt „X6d-3“ (und der Abschnitt zu X6d). Belege je Aussage wie im Datensatz (`belege`).

Auslegungen und Lesestärke:
- Kabel: Das Fehlbild „Hohlkreuz“ entfällt (zwei Versuche nicht lesbar); neu „Oberkörper weit vorgebeugt“ als Umkehrung von UNMC „leichter Winkel“ im Maß; UNMC nennt Anweisung, keinen Fehler, keine Folge, keine Richtung (GL-11). CSUN stützt `punkt.1`, `ablauf.2`, `ablauf.4`.
- Maschine: `belegOhneOrg` = `punkt.1`, `fehler.1`, `fehler.2` (nur Hersteller; GL-2). `fehler.2` trägt [1, 2]; der Satz zu CSUN steht im Text.
- Maschine: Die drei Geräte sind verschieden gebaut (CSUN Griffe und Gleitschiene, Life Fitness Polster und Fußplatte, Cybex Bauchpolster, Polster für Unterschenkel und Unterarme, Fußstange). Dass an der Cybex-Maschine der Unterschenkel des anderen Beins aufliegt, ist ein Schluss der Anleitung (GL-4). Das Bild ist eine Grundform.
- Startknie (Bild 56 Grad) und Rumpfneigung (Bild 20 Grad) sind Schemawerte; M2.2 „knees slightly flexed“ nennt kein bestimmtes Knie (GL-3); M2.6 „upright“ meint „am Polster bleiben“, im Bild liegt der Oberkörper an einem schrägen Polster (GL-1).
- Muskeln: Die Körperkarte unten zeigt nur das Gesäß (Katalog), das Bild der Maschine hebt Gesäß und Quadrizeps hervor (GL-9).
- Cybex: Datei beim Hersteller nicht abrufbar, Quelle ist das Portal manualmachine.com.

- Abnahme (Opus, 2b6f702): Kabelzug freigegeben, Maschine mit Auflagen GK3-1 (Polster liegt an der Brust, Ring in der Lücke) und GK3-2 („keine Folge eines Fehlers“) erfüllt; GK3-4 (`sub`) und GK3-5, GK3-6 miterledigt.

## Paket X7: Seitheben Maschine, Blätter „Gesicht zum Gerät“, „Mit Lehne“ und „Stehend“ (22.11.2026, Branch feature/exvis-x7; noch nicht freigegeben)

Wortlaut der Quellen: `docs/design-2.0/BELEGE-X7-SEITHEBEN-MASCHINE.md` (Q1 bis Q13). Je Teilaussage die Fundstelle steht in der Spalte „Fundstelle“ der drei Texttabellen im Bauplan X7 (`docs/PLAN-EXVIS-2.md`, Abschnitt „Texte“); die Datensätze tragen sie als `belege`.

Datensätze: „Seitheben Maschine“ (Blatt `brust`; Quellen [0] ACE Id 295, [1] CSUN, [2] Western University, alle `org:true`; [3] Life Fitness Insignia, [4] Hammer Select, `org:false`), „Seitheben Maschine|lehne“ ([0] BYU, [1] CSUN `org:true`; [2] Cybex VR3, [3] Matrix G7-S21 `org:false`), „Seitheben Maschine|stehend“ ([0] ACE Id 26 Kurzhanteln, [1] Precor RSL0502, [2] Ascendancy Fitness, alle `org:false`; [3] ACE Id 295 nur zum Vergleich, von keinem Beleg genannt).

Auslegungen der App (keine Sätze der Quellen):
- Blatt 1: Ellbogen 90 Grad nach Q1.3 und Q5.2; Q1.2 schreibt davor „arms slightly bent“ (GL-6, steht in `punkt.3.s`). Der Unterarm zeigt im Bild genau nach vorn (Folgerung des Schemas). „Drehpunkte“ für „machine pivots“, „knapp über“ für „just above“, „Brust raus“ für „chest-up“, „Stell den Sitz höher / tiefer“ (Folgerung aus „align“).
- Fehlbilder Blatt 1 und 2: Gegenteil der Einstellung (CSUN Q2.2, Life Fitness Q3.1, Hammer Strength Q4.1). Dass das Polster dann am Arm wandert, ist am Schema gerechnet (Blatt 1: Stelle 25,7 und 15,9 statt 24; Blatt 2: 43,5 und 39,0 statt 42,7) und passt zu Q3.6 und Q4.5. Das Fehlbild „Arme gestreckt“ ist gestrichen (GL-4).
- Blatt 3: alle Haltungssätze („Schultern unten und hinten“, Höhe, Senken) sind ACE Id 26 zum Seitheben mit Kurzhanteln und im Text so benannt; ACE Id 26 steht mit `org:false`, alle neun Aussagen mit Quellenliste stehen in `belegOhneOrg` (GL-3). Beide Fehlbilder zeigen das Gegenteil von Anweisungen. „ohne Schwung“ ist Wortlaut von Q12.5.
- Gewicht: kein Gewicht, keine Stufen im Blatt; die App ermittelt Gewichtsstufen je Übung selbst (2.28.0). Sitz-, Atmungs- und Schulterangaben: keine Quelle nennt Atmung oder hochgezogene Schultern für die Maschine.
- BYU: Seite der Personalabteilung mit Datum 8. Juni 2023 (GL-7); `org:true` nach dem Wortlaut von AS-E8 (3).
- Cybex und Matrix sind über Handbuch-Portale gelesen (manualslib.com, manuals.plus), nicht beim Hersteller.

