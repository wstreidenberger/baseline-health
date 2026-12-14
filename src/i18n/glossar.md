# Glossar für Übersetzungen (F8)

Gilt für alle Sprachdateien in `src/i18n/` und `src/i18n/parts/`. Deutsch ist die Quelle, Englisch die Rückfallsprache. Die Spalten halten die Fachbegriffe der Oberfläche einheitlich, besonders für die maschinell erzeugten Sprachen (Status `machine` in `status.json`; sie sind nicht von Muttersprachlern geprüft).

Regeln
- Platzhalter `{name}` und Plural-Syntax `{n, plural, one {…} other {…}}` unverändert übernehmen (Prüfung in `test/unit/i18n.spec.mjs`).
- Keine Emojis. Anrede: im Deutschen „du“; in den Sprachen mit Du/Sie-Wahl die vertraute Form (es tú, fr tu, it tu, pt você, nl je, pl ty, ru ты, tr sen).
- Zahlen, Datum und Einheiten formatiert `BL.i18n` über `Intl`, nie in Texten vorwegnehmen.
- Keine Diagnose- oder Therapieaussagen (MDR-Abgrenzung, siehe PLAN-STUFE2 1.4); „Referenzbereich“ und „Richtwert“ bleiben beschreibend.
- Eigennamen bleiben: Baseline, Health Connect, Apple Health, Fitbit, Anthropic, Claude, Aniva, LM Studio, Ollama, Don't Die, Longevity.

| Deutsch | English | Español | Français | Italiano | Português (BR) | Nederlands | Polski | Русский | Türkçe |
|---|---|---|---|---|---|---|---|---|---|
| Heute | Today | Hoy | Aujourd'hui | Oggi | Hoje | Vandaag | Dziś | Сегодня | Bugün |
| Training | Training | Entrenamiento | Entraînement | Allenamento | Treino | Training | Trening | Тренировки | Antrenman |
| Körper | Body | Cuerpo | Corps | Corpo | Corpo | Lichaam | Ciało | Тело | Vücut |
| Ernährung | Nutrition | Nutrición | Nutrition | Alimentazione | Alimentação | Voeding | Odżywianie | Питание | Beslenme |
| Coach | Coach | Coach | Coach | Coach | Coach | Coach | Coach | Коуч | Koç |
| Ziele | Goals | Objetivos | Objectifs | Obiettivi | Metas | Doelen | Cele | Цели | Hedefler |
| Fotos | Photos | Fotos | Photos | Foto | Fotos | Foto's | Zdjęcia | Фото | Fotoğraflar |
| Supplements | Supplements | Suplementos | Compléments | Integratori | Suplementos | Supplementen | Suplementy | Добавки | Takviyeler |
| Blutwerte | Blood work | Análisis de sangre | Analyses de sang | Esami del sangue | Exames de sangue | Bloedwaarden | Badania krwi | Анализы крови | Kan değerleri |
| Einstellungen | Settings | Ajustes | Réglages | Impostazioni | Configurações | Instellingen | Ustawienia | Настройки | Ayarlar |
| Profil & Mehr | Profile & More | Perfil y más | Profil et plus | Profilo e altro | Perfil e mais | Profiel en meer | Profil i więcej | Профиль и ещё | Profil ve daha fazlası |
| Erholung | Recovery | Recuperación | Récupération | Recupero | Recuperação | Herstel | Regeneracja | Восстановление | Toparlanma |
| Schlaf | Sleep | Sueño | Sommeil | Sonno | Sono | Slaap | Sen | Сон | Uyku |
| Tiefschlaf | Deep sleep | Sueño profundo | Sommeil profond | Sonno profondo | Sono profundo | Diepe slaap | Sen głęboki | Глубокий сон | Derin uyku |
| REM | REM | REM | REM | REM | REM | REM | REM | REM | REM |
| Ruhepuls | Resting heart rate | Frecuencia cardiaca en reposo | Fréquence cardiaque au repos | Frequenza cardiaca a riposo | Frequência cardíaca em repouso | Rusthartslag | Tętno spoczynkowe | Пульс покоя | Dinlenme nabzı |
| HRV | HRV | VFC | VFC | HRV | VFC | HRV | HRV | ВСР | KHD |
| Befund | Report (lab) | Informe | Rapport | Referto | Laudo | Uitslag | Wynik | Заключение | Rapor |
| Abnahme | Blood draw | Extracción | Prélèvement | Prelievo | Coleta | Bloedafname | Pobranie | Забор крови | Kan alımı |
| Referenzbereich | Reference range | Rango de referencia | Plage de référence | Intervallo di riferimento | Faixa de referência | Referentiebereik | Zakres referencyjny | Референсный диапазон | Referans aralığı |
| Richtwert | Guideline value | Valor orientativo | Valeur indicative | Valore indicativo | Valor de referência | Richtwaarde | Wartość orientacyjna | Ориентир | Yaklaşık değer |
| Einnahmezeit | Intake time | Hora de toma | Moment de prise | Momento di assunzione | Horário de uso | Inneemtijd | Pora przyjęcia | Время приёма | Alım zamanı |
| Einheit (Training) | Session | Sesión | Séance | Sessione | Sessão | Sessie | Sesja | Тренировка | Seans |
| Satz | Set | Serie | Série | Serie | Série | Set | Seria | Подход | Set |
| Wiederholungen (Wdh.) | Reps | Rep. | Rép. | Rip. | Reps | Herh. | Powt. | Повт. | Tekrar |
| RIR | RIR | RIR | RIR | RIR | RIR | RIR | RIR | RIR | RIR |
| Deload | Deload | Descarga | Décharge | Scarico | Deload | Deload | Deload | Разгрузка | Deload |
| Voreinstellung | Preset | Preajuste | Préréglage | Preimpostazione | Predefinição | Voorinstelling | Ustawienie wstępne | Пресет | Hazır ayar |
| Biologisches Alter | Biological age | Edad biológica | Âge biologique | Età biologica | Idade biológica | Biologische leeftijd | Wiek biologiczny | Биологический возраст | Biyolojik yaş |
| Einwilligung | Consent | Consentimiento | Consentement | Consenso | Consentimento | Toestemming | Zgoda | Согласие | Onay |
| Sicherung | Backup | Copia de seguridad | Sauvegarde | Backup | Backup | Back-up | Kopia zapasowa | Резервная копия | Yedek |
| Vorschlag | Suggestion | Sugerencia | Suggestion | Suggerimento | Sugestão | Suggestie | Propozycja | Предложение | Öneri |
| Rückgängig | Undo | Deshacer | Annuler | Annulla | Desfazer | Ongedaan maken | Cofnij | Отменить | Geri al |
| Premium | Premium | Premium | Premium | Premium | Premium | Premium | Premium | Премиум | Premium |
| Systemsprache | System language | Idioma del sistema | Langue du système | Lingua del sistema | Idioma do sistema | Systeemtaal | Język systemu | Язык системы | Sistem dili |
| maschinell übersetzt | machine translated | traducido automáticamente | traduit automatiquement | tradotto automaticamente | traduzido automaticamente | automatisch vertaald | przetłumaczone maszynowo | машинный перевод | makine çevirisi |

Marker-Namen (Blutwerte) folgen `src/data/bw-catalog.js`; in Übersetzungen als Schlüssel `marker.<id>` anlegen, sobald der Katalog umgestellt wird. Einheiten (mg/dl, mmol/l, ng/ml …) bleiben international.
