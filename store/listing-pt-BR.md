# Play Store listing (Português (Brasil))

Status: maschinell übersetzt aus listing-en.md (03.11.2026, Version 1.2). Nicht von Muttersprachlern geprüft; vor der Veröffentlichung gegenlesen lassen. Fachbegriffe nach src/i18n/glossar.md, Anrede wie in der App. Limits: Titel 30, Kurzbeschreibung 80, Beschreibung 4000 (`node store/check-listings.mjs`). Regeln: Wellness und Information, keine Diagnose-, Heil- oder Therapieversprechen; Aniva nur als gekennzeichneter Empfehlungslink.

## Title
Baseline: Longevidade e saúde

## Short description
Exames, treino, sono, longevidade: dados locais, sua IA, relatório médico

## Full description
O Baseline é o seu diário de saúde pessoal para biohacking e longevidade: exames de sangue, treino, sono, alimentação, suplementos, bem-estar e medições em um só lugar. Por padrão, seus dados ficam no seu aparelho: sem conta, sem anúncios, sem rastreamento.

COMECE PELO CHECK BASELINE

O check Baseline guia você pelos seus valores iniciais: perfil, um painel inicial de exames de sangue, testes físicos (estimativa de VO2max, força de preensão, teste de sentar e levantar, equilíbrio em uma perna), medidas corporais e um primeiro plano de treino.

O QUE O BASELINE FAZ

Exames de sangue: registre laudos de laboratório, acompanhe cada marcador ao longo do tempo, faixas de referência, conversão de unidades, idade biológica.
Treino: planos com rodízio, séries, cronômetro de descanso, recordes, sequências de movimento animadas com mapa do corpo.
Sono e recuperação: fases do sono, frequência cardíaca em repouso, VFC, zonas de frequência cardíaca, uma pontuação de recuperação do seu wearable.
Longevidade: VO2max comparado a uma tabela de referência publicada, força de preensão, composição corporal, curva diária de glicose do seu CGM com valores resumidos.
Suplementos e injeções: pacotes diários para marcar, regularidade ao longo do tempo, registro de injeções com rodízio de locais.
Bem-estar e experimentos: check-in diário; compare dois períodos das suas séries de medições (só estatística, sem interpretação).
Alimentação: calorias e proteínas, seu próprio banco de alimentos.

SUA PRÓPRIA IA

O coach funciona com a sua própria chave de API (Anthropic ou um provedor compatível). Ele registra refeições, bem-estar, doses, medições e séries de treino diretamente quando você pede, e você pode desfazer cada registro por 24 horas. Alterações e importações (laudos, rótulos, planos) aparecem antes como sugestão. Sem chave e consentimento, o app não envia nada.

Opcionalmente, você conecta o Baseline à sua própria conta do Claude ou do ChatGPT: com o seu consentimento expresso, o app envia resumos a um servidor (Cloudflare, UE) que você pode apagar a qualquer momento. Claude e ChatGPT só podem ler e fazer sugestões.

PARA A CONSULTA MÉDICA

O relatório para o médico reúne os dados que você mesmo registrou (valores de sangue, medicação, sinais vitais, treino, bem-estar, suas perguntas) em um PDF ou arquivo FHIR. Ele não contém nenhuma avaliação. Você decide quem o recebe.

PRIVACIDADE

Bloqueio do app com digital ou PIN do aparelho, exportação criptografada com a sua própria senha, vários perfis locais, nenhum SDK de análise. Dez idiomas, todos traduzidos automaticamente, exceto alemão e inglês.

HEALTH CONNECT

Se você permitir, o Baseline lê passos, frequência cardíaca, frequência cardíaca em repouso, VFC, sono, saturação de oxigênio, frequência respiratória, peso, gordura corporal, pressão arterial, calorias, VO2max, glicose no sangue e altura. Ele não grava nada de volta; você pode revogar cada permissão a qualquer momento.

AVISOS IMPORTANTES

O Baseline não é um dispositivo médico e serve para informação. O app não faz diagnósticos nem dá recomendações de tratamento ou de dose; as faixas de referência são orientativas. Relatórios e respostas do coach de IA não substituem a orientação médica e podem conter erros. Em caso de sintomas ou emergência, procure um médico ou o número de emergência local.

Aviso publicitário: na seção de exames de sangue e no check Baseline, o Baseline indica um fornecedor de exames (Aniva). É um link de indicação marcado como recomendação; o desenvolvedor pode receber uma comissão em caso de compra. O app funciona sem ele.

Para Android 8.0 ou superior. Todos os recursos são gratuitos nesta versão.

## Screenshots
Vorgaben und Aufnahmen wie in `store/listing-en.md` (1080 x 1920, dieselben acht Ansichten). Bildunterschriften in dieser Sprache:

| Nr. | Bildunterschrift |
|---|---|
| 1 | Seu dia num relance |
| 2 | Treino com sequência de movimento |
| 3 | Sono e recuperação |
| 4 | Exames de sangue ao longo do tempo |
| 5 | Coach com a sua própria chave |
| 6 | Seus números de longevidade |
| 7 | Relatório para a consulta médica |
| 8 | Seus dados ficam com você |
