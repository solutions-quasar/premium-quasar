/**
 * Master template of the plumber vertical (ERP › Démos Web › Modèle « Plombier »).
 *
 * plumberPreset({ lang, lang2, name, us }) → the fields of a complete plumber demo: the 4 pages of the offer (Home,
 * main service page, About, Contact) + one page per service (opened from its card), services, section copy, hero
 * texts, sample reviews, and the ERP demo data (demo.erp: team, pipeline, 18 fictional customers, calendar, inbox),
 * so a copied demo needs no AI at all. `_fr` fields hold the second language: French (Canada) or Spanish (lang2 'es', US).
 * applyPlumberTemplate(demo) → the demo turned into a plumber demo, keeping what it already has (name, contact, brand,
 * photos, about text, real services and reviews) and adding what is missing.
 *
 * Sample reviews are marked sample: true (the site shows "Simulated review" and no average rating). ERP customers are
 * fictional: example.com emails, 555-01xx phone numbers. Dates are relative to today so the demo always looks current.
 */
export const PLUMBER_RX = /plomb|plumb|plomer|fontaner|d[ée]bouch|drain cleaning|water heater|chauffe-eau/i;
export const isPlumberIndustry = (d) => PLUMBER_RX.test(`${d?.industry || ''} ${d?.clinicName || ''}`);

const IMG = 'https://solutionsquasar.ca/demo/assets/verticals';

// [en, fr, es] of each service page: title, navLabel, heroHeadline, heroSubhead, content, points, steps, faq
const P = (t, n, h, s, c, points, steps, faq) => ({ title: t, navLabel: n, heroHeadline: h, heroSubhead: s, content: c, points, steps, faq });
const it = (pairs) => pairs.map(([title, text]) => ({ title, text }));

const SERVICE_PAGES = [
    {
        slug: 'residential-plumbing', service: 'Residential plumbing', img: 'svc-plumbing', nav: true,
        en: P('Residential plumbing', 'Plumbing', 'Plumbing repairs done right the first time', 'Leaks, clogs, new fixtures or a renovation: a licensed plumber comes with the right parts and gives you the price before starting.',
            'A leak under the sink, a toilet that keeps running or a bathroom renovation: every plumbing job starts with a clear diagnosis. We arrive on time, protect your floors and explain what we see before touching anything.\nYou get the price before we start, the work is cleaned up when we leave, and the job is guaranteed.',
            it([['Leaks and repairs', 'Faucets, toilets, pipes and valves repaired or replaced with quality parts.'], ['New fixtures', 'Sinks, toilets, showers and dishwashers installed and tested.'], ['Renovations', 'Rough-in and finishing plumbing for kitchens and bathrooms.'], ['Clean work', 'Floor protection, cleanup when we leave, and a guaranteed job.']]),
            it([['You call or book', 'Tell us what is happening; we give you a time window that suits you.'], ['Diagnosis and price', 'The plumber finds the cause and gives you the price before starting.'], ['Repair and test', 'The work is done, tested in front of you and cleaned up.']]),
            it([['Do you give the price before starting?', 'Yes. After the diagnosis, you get the price and decide before any work begins.'], ['Do you handle emergencies?', 'Call us: we tell you right away when a plumber can be there.'], ['Is the work guaranteed?', 'Yes. Parts and labour are guaranteed; the details are written on your invoice.']])),
        fr: P('Plomberie résidentielle', 'Plomberie', 'Des réparations bien faites du premier coup', 'Fuite, bouchon, nouvel appareil ou rénovation : un plombier certifié arrive avec les bonnes pièces et vous donne le prix avant de commencer.',
            'Une fuite sous l’évier, une toilette qui coule sans arrêt ou une salle de bain à rénover : chaque travail commence par un diagnostic clair. Nous arrivons à l’heure, protégeons vos planchers et vous expliquons ce que nous voyons avant de toucher à quoi que ce soit.\nVous connaissez le prix avant le début des travaux, tout est nettoyé à notre départ et le travail est garanti.',
            it([['Fuites et réparations', 'Robinets, toilettes, tuyaux et valves réparés ou remplacés avec des pièces de qualité.'], ['Nouveaux appareils', 'Éviers, toilettes, douches et lave-vaisselle installés et testés.'], ['Rénovations', 'Plomberie brute et de finition pour cuisines et salles de bain.'], ['Travail propre', 'Planchers protégés, nettoyage au départ et travail garanti.']]),
            it([['Vous appelez ou réservez', 'Dites-nous ce qui se passe : nous vous proposons une plage horaire qui vous convient.'], ['Diagnostic et prix', 'Le plombier trouve la cause et vous donne le prix avant de commencer.'], ['Réparation et test', 'Les travaux sont faits, testés devant vous et nettoyés.']]),
            it([['Donnez-vous le prix avant de commencer?', 'Oui. Après le diagnostic, vous recevez le prix et vous décidez avant le début des travaux.'], ['Faites-vous les urgences?', 'Appelez-nous : nous vous disons tout de suite quand un plombier peut passer.'], ['Le travail est-il garanti?', 'Oui. Pièces et main-d’œuvre sont garanties; les détails sont inscrits sur votre facture.']])),
        es: P('Plomería residencial', 'Plomería', 'Reparaciones bien hechas a la primera', 'Fugas, atascos, aparatos nuevos o una remodelación: un plomero con licencia llega con las piezas correctas y le da el precio antes de empezar.',
            'Una fuga bajo el fregadero, un inodoro que no deja de correr o un baño por remodelar: cada trabajo empieza con un diagnóstico claro. Llegamos a tiempo, protegemos sus pisos y le explicamos lo que vemos antes de tocar nada.\nUsted conoce el precio antes de empezar, todo queda limpio al terminar y el trabajo está garantizado.',
            it([['Fugas y reparaciones', 'Grifos, inodoros, tuberías y válvulas reparados o reemplazados con piezas de calidad.'], ['Aparatos nuevos', 'Fregaderos, inodoros, duchas y lavavajillas instalados y probados.'], ['Remodelaciones', 'Plomería de obra y de acabado para cocinas y baños.'], ['Trabajo limpio', 'Pisos protegidos, limpieza al terminar y trabajo garantizado.']]),
            it([['Llame o reserve', 'Cuéntenos qué pasa; le damos un horario que le convenga.'], ['Diagnóstico y precio', 'El plomero encuentra la causa y le da el precio antes de empezar.'], ['Reparación y prueba', 'El trabajo se hace, se prueba frente a usted y se limpia.']]),
            it([['¿Dan el precio antes de empezar?', 'Sí. Tras el diagnóstico, recibe el precio y decide antes de cualquier trabajo.'], ['¿Atienden emergencias?', 'Llámenos: le decimos enseguida cuándo puede llegar un plomero.'], ['¿El trabajo está garantizado?', 'Sí. Piezas y mano de obra están garantizadas; los detalles figuran en su factura.']]))
    },
    {
        slug: 'water-heaters', service: 'Water heaters', img: 'svc-water-heater',
        en: P('Water heaters', 'Water heaters', 'Hot water back, without the guesswork', 'Repair or replacement of electric and gas water heaters, tank or tankless, installed to code and tested.',
            'No hot water, a leaking tank or a heater near the end of its life: we check the unit, tell you if a repair is worth it, and give you the price of each option.\nWhen it is time to replace it, we size the new heater for your household, install it to code, haul the old one away and test everything before leaving.',
            it([['Repair or replace', 'An honest opinion on what is worth repairing, with the price of each option.'], ['Tank or tankless', 'Electric, gas or tankless models sized for your household.'], ['Installed to code', 'Safety valve, connections and venting checked and tested.'], ['Old unit removed', 'We haul away and dispose of the old water heater.']]),
            it([['Check the unit', 'Age, leaks, elements or burner: we find what is wrong.'], ['Choose the option', 'Repair or new heater, with the price before we start.'], ['Install and test', 'Installed, tested, and the old unit taken away.']]),
            it([['How long does a water heater last?', 'Often 10 to 15 years depending on the model and the water; we check yours and tell you honestly.'], ['Can you install it the same day?', 'Often, when the model is in stock. We confirm when you call.'], ['Do you install tankless water heaters?', 'Yes, when your home allows it. We check the gas line or electrical supply first.']])),
        fr: P('Chauffe-eau', 'Chauffe-eau', 'L’eau chaude de retour, sans deviner', 'Réparation ou remplacement de chauffe-eau électriques et au gaz, avec ou sans réservoir, installés selon le code et testés.',
            'Plus d’eau chaude, un réservoir qui fuit ou un chauffe-eau en fin de vie : nous vérifions l’appareil, vous disons si une réparation vaut la peine et vous donnons le prix de chaque option.\nQuand il faut le remplacer, nous choisissons un modèle adapté à votre famille, l’installons selon le code, repartons avec l’ancien et testons tout avant de partir.',
            it([['Réparer ou remplacer', 'Un avis honnête sur ce qui vaut la peine d’être réparé, avec le prix de chaque option.'], ['Avec ou sans réservoir', 'Modèles électriques, au gaz ou instantanés, adaptés à votre famille.'], ['Installé selon le code', 'Soupape de sûreté, raccords et évacuation vérifiés et testés.'], ['Ancien appareil retiré', 'Nous repartons avec l’ancien chauffe-eau et en disposons.']]),
            it([['Vérifier l’appareil', 'Âge, fuite, éléments ou brûleur : nous trouvons le problème.'], ['Choisir l’option', 'Réparation ou nouvel appareil, avec le prix avant de commencer.'], ['Installer et tester', 'Installé, testé, et l’ancien appareil emporté.']]),
            it([['Combien de temps dure un chauffe-eau?', 'Souvent de 10 à 15 ans selon le modèle et l’eau; nous vérifions le vôtre et vous le disons franchement.'], ['Pouvez-vous l’installer le jour même?', 'Souvent, quand le modèle est en stock. Nous vous le confirmons au téléphone.'], ['Installez-vous des chauffe-eau instantanés?', 'Oui, quand votre maison le permet. Nous vérifions d’abord l’alimentation au gaz ou électrique.']])),
        es: P('Calentadores de agua', 'Calentadores', 'Vuelva a tener agua caliente, sin adivinar', 'Reparación o reemplazo de calentadores eléctricos y de gas, con o sin tanque, instalados según el código y probados.',
            'Sin agua caliente, un tanque con fugas o un calentador al final de su vida: revisamos el equipo, le decimos si vale la pena repararlo y le damos el precio de cada opción.\nCuando toca reemplazarlo, elegimos un modelo adecuado para su hogar, lo instalamos según el código, nos llevamos el viejo y probamos todo antes de irnos.',
            it([['Reparar o reemplazar', 'Una opinión honesta sobre qué vale la pena reparar, con el precio de cada opción.'], ['Con o sin tanque', 'Modelos eléctricos, de gas o instantáneos, adecuados a su hogar.'], ['Instalado según el código', 'Válvula de seguridad, conexiones y ventilación revisadas y probadas.'], ['Retiro del equipo viejo', 'Nos llevamos y desechamos el calentador viejo.']]),
            it([['Revisar el equipo', 'Edad, fugas, resistencias o quemador: encontramos la falla.'], ['Elegir la opción', 'Reparación o equipo nuevo, con el precio antes de empezar.'], ['Instalar y probar', 'Instalado, probado y el equipo viejo retirado.']]),
            it([['¿Cuánto dura un calentador de agua?', 'A menudo de 10 a 15 años según el modelo y el agua; revisamos el suyo y se lo decimos con franqueza.'], ['¿Pueden instalarlo el mismo día?', 'A menudo, cuando el modelo está en existencia. Se lo confirmamos por teléfono.'], ['¿Instalan calentadores sin tanque?', 'Sí, cuando su casa lo permite. Primero revisamos la línea de gas o la alimentación eléctrica.']]))
    },
    {
        slug: 'drain-cleaning', service: 'Drain cleaning', img: 'svc-drain',
        en: P('Drain cleaning', 'Drains', 'Clogged drain? Flowing again today', 'Sinks, toilets, showers and main sewer lines cleared with professional equipment, and a camera when the cause is deeper.',
            'A slow sink is annoying; a backed-up floor drain is urgent. We clear the blockage with the right equipment for the pipe, without damaging it.\nWhen a clog keeps coming back, a camera inspection shows the cause (roots, grease, a broken pipe) so you fix it once.',
            it([['Every drain', 'Sinks, toilets, tubs, showers, floor drains and main lines.'], ['Pro equipment', 'Cables and water jetting sized for each pipe.'], ['Camera inspection', 'We see the cause instead of guessing.'], ['Advice to prevent it', 'What to avoid so the clog does not come back.']]),
            it([['Tell us the symptoms', 'Which drain, since when, and whether water is backing up.'], ['Clear the line', 'The right tool for the pipe, without damaging it.'], ['Check and advise', 'Water test, camera if needed, and tips to avoid a repeat.']]),
            it([['Why does my drain keep clogging?', 'Grease, roots or a sagging pipe are common causes. A camera inspection shows which one.'], ['Can chemical drain cleaners damage pipes?', 'They can harm older pipes and rarely clear the full blockage. A mechanical cleaning is safer.'], ['Do you clean main sewer lines?', 'Yes, from the cleanout, with equipment sized for the line.']])),
        fr: P('Débouchage', 'Débouchage', 'Un drain bouché? Ça recoule aujourd’hui', 'Éviers, toilettes, douches et drain principal débouchés avec de l’équipement professionnel, et une caméra quand la cause est plus loin.',
            'Un évier lent, c’est agaçant; un drain de plancher qui refoule, c’est urgent. Nous dégageons le bouchon avec le bon équipement pour le tuyau, sans l’abîmer.\nQuand un bouchon revient sans cesse, une inspection par caméra montre la cause (racines, gras, tuyau brisé) pour régler le problème une fois pour toutes.',
            it([['Tous les drains', 'Éviers, toilettes, bains, douches, drains de plancher et drain principal.'], ['Équipement pro', 'Furets et nettoyage haute pression adaptés à chaque tuyau.'], ['Inspection par caméra', 'Nous voyons la cause au lieu de deviner.'], ['Conseils de prévention', 'Ce qu’il faut éviter pour que le bouchon ne revienne pas.']]),
            it([['Décrivez les symptômes', 'Quel drain, depuis quand, et si l’eau refoule.'], ['Dégager la conduite', 'Le bon outil pour le tuyau, sans l’abîmer.'], ['Vérifier et conseiller', 'Test d’écoulement, caméra au besoin et conseils pour éviter que ça revienne.']]),
            it([['Pourquoi mon drain se bouche-t-il sans cesse?', 'Le gras, les racines ou un tuyau affaissé sont des causes fréquentes. Une inspection par caméra montre laquelle.'], ['Les produits chimiques abîment-ils les tuyaux?', 'Ils peuvent endommager les vieux tuyaux et dégagent rarement tout le bouchon. Un débouchage mécanique est plus sûr.'], ['Débouchez-vous le drain principal?', 'Oui, par le regard de nettoyage, avec un équipement adapté à la conduite.']])),
        es: P('Destape de drenajes', 'Drenajes', '¿Drenaje tapado? Vuelve a correr hoy', 'Fregaderos, inodoros, duchas y línea principal destapados con equipo profesional, y cámara cuando la causa está más lejos.',
            'Un fregadero lento es molesto; un drenaje de piso que se regresa es urgente. Quitamos el tapón con el equipo correcto para la tubería, sin dañarla.\nCuando un tapón vuelve una y otra vez, una inspección con cámara muestra la causa (raíces, grasa, tubo roto) para resolverlo de una vez.',
            it([['Todos los drenajes', 'Fregaderos, inodoros, tinas, duchas, drenajes de piso y línea principal.'], ['Equipo profesional', 'Sondas e hidrolimpieza adecuadas a cada tubería.'], ['Inspección con cámara', 'Vemos la causa en lugar de adivinar.'], ['Consejos de prevención', 'Qué evitar para que el tapón no regrese.']]),
            it([['Cuéntenos los síntomas', 'Qué drenaje, desde cuándo y si el agua se regresa.'], ['Destapar la línea', 'La herramienta correcta, sin dañar la tubería.'], ['Revisar y aconsejar', 'Prueba de flujo, cámara si hace falta y consejos para que no vuelva.']]),
            it([['¿Por qué se tapa mi drenaje una y otra vez?', 'La grasa, las raíces o un tubo hundido son causas comunes. Una inspección con cámara muestra cuál.'], ['¿Los destapadores químicos dañan la tubería?', 'Pueden dañar tuberías viejas y rara vez quitan todo el tapón. Una limpieza mecánica es más segura.'], ['¿Limpian la línea principal?', 'Sí, desde el registro, con equipo adecuado a la línea.']]))
    },
    {
        slug: 'sump-pumps', service: 'Sump pumps', img: 'svc-sump-pump',
        en: P('Sump pumps', 'Sump pumps', 'A dry basement, even in the spring thaw', 'Sump pump installation, replacement and battery backup, tested so it starts when the water rises.',
            'A sump pump that fails during a storm or the spring thaw can flood a finished basement in hours. We install or replace the pump, the check valve and the discharge line, then test the float in front of you.\nA battery backup keeps the pump running during a power outage, exactly when you need it most.',
            it([['Install or replace', 'Pump, check valve and discharge line, sized for your pit.'], ['Battery backup', 'Keeps pumping during a power outage.'], ['Float test', 'We fill the pit and watch it start and stop.'], ['Yearly check', 'A quick inspection before the spring thaw.']]),
            it([['Check the pit', 'Pump age, float, check valve and discharge.'], ['Install the pump', 'The right pump for the pit, with a backup if you want one.'], ['Test it', 'Water in the pit, start, stop, and no leaks.']]),
            it([['How long does a sump pump last?', 'Often 7 to 10 years. We test yours and tell you if it is time to replace it.'], ['Do I need a battery backup?', 'If your basement is finished or storms often cut the power, it is strongly recommended.'], ['Can you add a pump where there is none?', 'Often yes, depending on the foundation. We look on site and give you the price first.']])),
        fr: P('Pompe de puisard', 'Pompe de puisard', 'Un sous-sol au sec, même à la fonte des neiges', 'Installation, remplacement et pompe de secours à batterie, testés pour démarrer quand l’eau monte.',
            'Une pompe de puisard qui lâche pendant un orage ou à la fonte des neiges peut inonder un sous-sol fini en quelques heures. Nous installons ou remplaçons la pompe, le clapet et la sortie, puis testons la flotte devant vous.\nUne pompe de secours à batterie continue de pomper pendant une panne de courant, exactement quand vous en avez besoin.',
            it([['Installer ou remplacer', 'Pompe, clapet et sortie, adaptés à votre puisard.'], ['Secours à batterie', 'Continue de pomper pendant une panne de courant.'], ['Test de la flotte', 'Nous remplissons le puisard et la regardons démarrer et arrêter.'], ['Vérification annuelle', 'Une inspection rapide avant la fonte des neiges.']]),
            it([['Vérifier le puisard', 'Âge de la pompe, flotte, clapet et sortie.'], ['Installer la pompe', 'La bonne pompe pour le puisard, avec secours si vous le voulez.'], ['Tester', 'De l’eau dans le puisard, démarrage, arrêt et aucune fuite.']]),
            it([['Combien de temps dure une pompe de puisard?', 'Souvent de 7 à 10 ans. Nous testons la vôtre et vous disons s’il est temps de la changer.'], ['Ai-je besoin d’une pompe de secours?', 'Si votre sous-sol est fini ou que les orages coupent souvent le courant, c’est fortement recommandé.'], ['Pouvez-vous ajouter une pompe s’il n’y en a pas?', 'Souvent oui, selon la fondation. Nous regardons sur place et vous donnons le prix d’abord.']])),
        es: P('Bombas de sumidero', 'Bombas de sumidero', 'Un sótano seco, incluso con las tormentas', 'Instalación, reemplazo y respaldo con batería, probados para arrancar cuando sube el agua.',
            'Una bomba de sumidero que falla durante una tormenta puede inundar un sótano terminado en pocas horas. Instalamos o reemplazamos la bomba, la válvula de retención y la descarga, y probamos el flotador frente a usted.\nUn respaldo con batería sigue bombeando durante un apagón, justo cuando más lo necesita.',
            it([['Instalar o reemplazar', 'Bomba, válvula de retención y descarga, adecuadas a su fosa.'], ['Respaldo con batería', 'Sigue bombeando durante un apagón.'], ['Prueba del flotador', 'Llenamos la fosa y la vemos arrancar y parar.'], ['Revisión anual', 'Una inspección rápida antes de la temporada de lluvias.']]),
            it([['Revisar la fosa', 'Edad de la bomba, flotador, válvula y descarga.'], ['Instalar la bomba', 'La bomba correcta, con respaldo si lo desea.'], ['Probar', 'Agua en la fosa, arranque, paro y sin fugas.']]),
            it([['¿Cuánto dura una bomba de sumidero?', 'A menudo de 7 a 10 años. Probamos la suya y le decimos si es hora de cambiarla.'], ['¿Necesito un respaldo con batería?', 'Si su sótano está terminado o las tormentas cortan la luz a menudo, es muy recomendable.'], ['¿Pueden agregar una bomba donde no hay?', 'A menudo sí, según la cimentación. Lo vemos en sitio y le damos el precio primero.']]))
    },
    {
        slug: 'backflow-valves', service: 'Backflow valves', img: 'svc-backflow',
        en: P('Backflow valves', 'Backflow valves', 'Stop the sewer from backing up into your basement', 'Backwater valve installation, inspection and cleaning, so a heavy rain does not push sewage into your home.',
            'During heavy rain, the municipal sewer can back up into basement drains. A backwater valve closes automatically and keeps that water out.\nWe install the valve on the main line, show you how to check it, and inspect and clean existing valves so they close when it counts. Many insurers ask for one.',
            it([['Installation', 'Valve installed on the main line, with an access cover for inspection.'], ['Inspection and cleaning', 'Existing valves checked and cleaned so the flap closes.'], ['For your insurer', 'An invoice describing the work, often requested by insurers.'], ['Clear explanation', 'We show you where it is and how to check it.']]),
            it([['Look at the drains', 'Where the main line runs and what kind of valve fits.'], ['Install the valve', 'Floor opened, valve installed, cover finished cleanly.'], ['Test and explain', 'Valve tested, and we show you how to check it each year.']]),
            it([['Do I need a backwater valve?', 'If your basement has drains below street level, it is strongly recommended, and many municipalities require one in new work.'], ['Does my insurer require it?', 'Many insurers ask for one for sewer backup coverage. Check your policy; we give you an invoice describing the work.'], ['How often should it be checked?', 'At least once a year, and after a heavy rain.']])),
        fr: P('Clapet antiretour', 'Clapet antiretour', 'Empêchez l’égout de refouler dans votre sous-sol', 'Installation, inspection et nettoyage de clapets antiretour, pour qu’une forte pluie ne fasse pas refouler l’égout chez vous.',
            'Lors de fortes pluies, l’égout municipal peut refouler par les drains du sous-sol. Un clapet antiretour se ferme tout seul et garde cette eau dehors.\nNous installons le clapet sur le drain principal, vous montrons comment le vérifier, et inspectons et nettoyons les clapets existants pour qu’ils se ferment au bon moment. Plusieurs assureurs l’exigent.',
            it([['Installation', 'Clapet installé sur le drain principal, avec un couvercle d’accès pour l’inspection.'], ['Inspection et nettoyage', 'Clapets existants vérifiés et nettoyés pour que la palette se ferme.'], ['Pour votre assureur', 'Une facture qui décrit les travaux, souvent demandée par les assureurs.'], ['Explication claire', 'Nous vous montrons où il est et comment le vérifier.']]),
            it([['Examiner les drains', 'Le parcours du drain principal et le type de clapet qui convient.'], ['Installer le clapet', 'Plancher ouvert, clapet installé, couvercle fini proprement.'], ['Tester et expliquer', 'Clapet testé, et nous vous montrons comment le vérifier chaque année.']]),
            it([['Ai-je besoin d’un clapet antiretour?', 'Si votre sous-sol a des drains sous le niveau de la rue, c’est fortement recommandé, et plusieurs municipalités l’exigent.'], ['Mon assureur l’exige-t-il?', 'Plusieurs assureurs le demandent pour la couverture refoulement d’égout. Vérifiez votre police; nous vous remettons une facture qui décrit les travaux.'], ['À quelle fréquence faut-il le vérifier?', 'Au moins une fois par année, et après une forte pluie.']])),
        es: P('Válvulas antirretorno', 'Válvulas antirretorno', 'Evite que el drenaje se regrese a su sótano', 'Instalación, inspección y limpieza de válvulas antirretorno, para que una lluvia fuerte no regrese aguas negras a su casa.',
            'Con lluvias fuertes, el drenaje municipal puede regresarse por los drenajes del sótano. Una válvula antirretorno se cierra sola y mantiene esa agua afuera.\nInstalamos la válvula en la línea principal, le mostramos cómo revisarla, e inspeccionamos y limpiamos las válvulas existentes para que cierren cuando importa. Muchas aseguradoras la piden.',
            it([['Instalación', 'Válvula instalada en la línea principal, con tapa de acceso para inspección.'], ['Inspección y limpieza', 'Válvulas existentes revisadas y limpiadas para que la compuerta cierre.'], ['Para su aseguradora', 'Una factura que describe el trabajo, a menudo pedida por las aseguradoras.'], ['Explicación clara', 'Le mostramos dónde está y cómo revisarla.']]),
            it([['Revisar los drenajes', 'Por dónde pasa la línea principal y qué válvula conviene.'], ['Instalar la válvula', 'Piso abierto, válvula instalada y tapa bien terminada.'], ['Probar y explicar', 'Válvula probada, y le mostramos cómo revisarla cada año.']]),
            it([['¿Necesito una válvula antirretorno?', 'Si su sótano tiene drenajes bajo el nivel de la calle, es muy recomendable, y muchos municipios la exigen.'], ['¿Mi aseguradora la exige?', 'Muchas aseguradoras la piden para la cobertura por retorno de drenaje. Revise su póliza; le damos una factura que describe el trabajo.'], ['¿Cada cuánto hay que revisarla?', 'Al menos una vez al año, y después de una lluvia fuerte.']]))
    }
];

// ERP demo: the same fictional plumbing company in French or English (the ERP demo has one language)
function erpData(lang, areaCode) {
    const fr = lang === 'fr';
    const X = (f, e) => (fr ? f : e);
    const svc = fr ? ['Plomberie résidentielle', 'Chauffe-eau', 'Débouchage', 'Pompe de puisard', 'Clapet antiretour'] : ['Residential plumbing', 'Water heaters', 'Drain cleaning', 'Sump pumps', 'Backflow valves'];
    const stages = [
        { key: 'new', label: 'New request', label_fr: 'Nouvelle demande' },
        { key: 'called', label: 'Called back', label_fr: 'Rappelé' },
        { key: 'visit', label: 'Visit booked', label_fr: 'Visite prévue' },
        { key: 'quote', label: 'Quote sent', label_fr: 'Soumission envoyée' },
        { key: 'won', label: 'Job confirmed', label_fr: 'Travaux confirmés' }
    ];
    const team = fr
        ? [{ name: 'Martin Lavoie', role: 'Owner, master plumber', role_fr: 'Propriétaire, maître plombier' }, { name: 'Julie Bernier', role: 'Dispatch', role_fr: 'Répartition' }, { name: 'Kevin Roy', role: 'Plumber', role_fr: 'Plombier' }]
        : [{ name: 'Mike Carter', role: 'Owner, master plumber', role_fr: 'Propriétaire, maître plombier' }, { name: 'Sarah Lewis', role: 'Dispatch', role_fr: 'Répartition' }, { name: 'Dylan Brooks', role: 'Plumber', role_fr: 'Plombier' }];
    // [name fr, name en, stage, value, service, source, days ago, owner, note fr, note en]
    const C = [
        ['Sophie Gagnon', 'Emily Johnson', 'new', 0, 2, 'website', 0, 1, 'Évier de cuisine qui se vide très lentement depuis 3 jours.', 'Kitchen sink draining very slowly for 3 days.'],
        ['Marc Tremblay', 'Jason Miller', 'new', 0, 1, 'google', 0, 1, 'Plus d’eau chaude ce matin, chauffe-eau de 14 ans.', 'No hot water this morning, 14-year-old water heater.'],
        ['Nadia Roy', 'Ashley Davis', 'new', 0, 4, 'facebook', 1, 0, 'Demande un prix pour un clapet antiretour, exigé par son assureur.', 'Wants a price for a backwater valve, required by her insurer.'],
        ['Éric Bouchard', 'Brian Wilson', 'new', 0, 0, 'phone', 1, 1, 'Toilette qui coule sans arrêt au 2e étage.', 'Upstairs toilet keeps running.'],
        ['Chloé Pelletier', 'Megan Moore', 'called', 0, 3, 'website', 2, 0, 'Pompe de puisard bruyante, sous-sol fini. Veut une pompe de secours.', 'Noisy sump pump, finished basement. Wants a battery backup.'],
        ['Simon Lavallée', 'Kevin Taylor', 'called', 0, 0, 'referral', 3, 2, 'Référé par un voisin. Fuite sous la douche, plafond taché en bas.', 'Referred by a neighbour. Leak under the shower, stain on the ceiling below.'],
        ['Isabelle Fortin', 'Laura Anderson', 'called', 0, 2, 'instagram', 3, 1, 'Drain de plancher qui refoule après la pluie.', 'Floor drain backing up after rain.'],
        ['David Morin', 'Ryan Thomas', 'visit', 0, 1, 'google', 4, 0, 'Remplacement du chauffe-eau 60 gal. Visite pour vérifier l’espace.', '60-gal water heater replacement. Visit to check the space.'],
        ['Annie Girard', 'Rachel Jackson', 'visit', 0, 0, 'website', 5, 2, 'Rénovation de salle de bain : déplacer la toilette et ajouter une douche.', 'Bathroom renovation: move the toilet and add a shower.'],
        ['Louis Bergeron', 'Steven White', 'visit', 0, 4, 'phone', 6, 0, 'Sous-sol inondé l’an dernier. Veut clapet + inspection caméra.', 'Basement flooded last year. Wants a valve + camera inspection.'],
        ['Julie Côté', 'Nicole Harris', 'quote', 2850, 1, 'website', 7, 0, 'Soumission chauffe-eau instantané envoyée. Rappeler jeudi.', 'Tankless water heater quote sent. Call back Thursday.'],
        ['Patrick Ouellet', 'Mark Martin', 'quote', 1650, 4, 'facebook', 9, 0, 'Soumission clapet antiretour + nettoyage du drain principal.', 'Quote for backwater valve + main line cleaning.'],
        ['Mélanie Gauthier', 'Amanda Thompson', 'quote', 4200, 0, 'referral', 11, 2, 'Plomberie complète d’une salle de bain. Hésite entre deux options.', 'Full bathroom plumbing. Deciding between two options.'],
        ['François Caron', 'Daniel Garcia', 'quote', 890, 3, 'google', 12, 1, 'Pompe de puisard + secours à batterie.', 'Sump pump + battery backup.'],
        ['Valérie Dubé', 'Jessica Martinez', 'won', 1980, 1, 'website', 15, 0, 'Chauffe-eau 60 gal installé. Client satisfait, demander un avis.', '60-gal water heater installed. Happy customer, ask for a review.'],
        ['Mathieu Lessard', 'Chris Robinson', 'won', 420, 2, 'phone', 18, 2, 'Débouchage du drain principal + inspection caméra.', 'Main line cleared + camera inspection.'],
        ['Catherine Paquette', 'Lisa Clark', 'won', 1450, 4, 'google', 24, 0, 'Clapet antiretour installé, facture envoyée à l’assureur.', 'Backwater valve installed, invoice sent to the insurer.'],
        ['Alexandre Poirier', 'Matt Lewis', 'won', 3600, 0, 'referral', 31, 2, 'Rénovation de cuisine : plomberie brute et finition.', 'Kitchen renovation: rough-in and finishing.']
    ];
    const ascii = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const contacts = C.map(([nf, ne, stage, value, s, source, createdDaysAgo, owner, notef, notee], i) => {
        const name = fr ? nf : ne;
        const [first, last] = name.split(' ');
        return { name, company: '', email: `${ascii(first)}.${ascii(last)}@example.com`, phone: `(${areaCode}) 555-01${String(10 + i).padStart(2, '0')}`, city: '', source, stage, value, service: svc[s], tags: [], notes: fr ? notef : notee, createdDaysAgo, owner };
    });
    const last = (i) => contacts[i].name.split(' ')[1];
    // [title fr, title en, contact, day, start, minutes, type, owner]
    const E = [
        [`Visite – ${last(7)}`, `Site visit – ${last(7)}`, 7, 0, '08:30', 60, 'visit', 0],
        [`Débouchage – ${last(6)}`, `Drain cleaning – ${last(6)}`, 6, 0, '10:30', 90, 'appointment', 1],
        [`Rappel soumission – ${last(10)}`, `Quote follow-up – ${last(10)}`, 10, 0, '13:30', 15, 'call', 0],
        [`Fuite de douche – ${last(5)}`, `Shower leak – ${last(5)}`, 5, 1, '09:00', 120, 'appointment', 2],
        [`Visite salle de bain – ${last(8)}`, `Bathroom visit – ${last(8)}`, 8, 1, '14:00', 60, 'visit', 2],
        [`Pompe de puisard – ${last(4)}`, `Sump pump – ${last(4)}`, 4, 2, '08:00', 120, 'appointment', 0],
        [`Clapet + caméra – ${last(9)}`, `Valve + camera – ${last(9)}`, 9, 3, '09:30', 90, 'visit', 0],
        [`Toilette – ${last(3)}`, `Toilet repair – ${last(3)}`, 3, 2, '13:00', 60, 'appointment', 1],
        [`Rappel – ${last(11)}`, `Call back – ${last(11)}`, 11, 3, '16:00', 15, 'call', 0],
        [`Installation chauffe-eau – ${last(10)}`, `Water heater install – ${last(10)}`, 10, 6, '08:00', 180, 'appointment', 0],
        [`Plomberie cuisine – ${last(17)}`, `Kitchen plumbing – ${last(17)}`, 17, -2, '08:00', 240, 'appointment', 2],
        [`Débouchage drain principal – ${last(15)}`, `Main line cleaning – ${last(15)}`, 15, -3, '10:00', 90, 'appointment', 2],
        [`Commande de pièces`, `Order parts`, 12, 1, '07:30', 30, 'task', 1],
        [`Suivi d’avis – ${last(14)}`, `Review follow-up – ${last(14)}`, 14, 4, '11:00', 15, 'call', 1]
    ];
    const events = E.map(([tf, te, contact, dayOffset, start, duration, type, owner]) => ({ title: fr ? tf : te, contact, dayOffset, start, duration, type, owner }));
    const m = (from, f, e, minutesAgo) => ({ from, text: fr ? f : e, minutesAgo });
    const conversations = [
        { contact: 1, channel: 'sms', unread: true, messages: [
            m('client', 'Bonjour, plus d’eau chaude ce matin. Pouvez-vous passer aujourd’hui?', 'Hi, no hot water this morning. Can someone come today?', 42),
            m('ai', 'Bonjour! Désolé pour l’eau froide. Votre chauffe-eau est-il électrique ou au gaz, et voyez-vous de l’eau autour?', 'Hi! Sorry about the cold water. Is your water heater electric or gas, and do you see any water around it?', 41),
            m('client', 'Électrique, il a environ 14 ans. Pas d’eau par terre.', 'Electric, about 14 years old. No water on the floor.', 38),
            m('ai', 'Merci. Je peux vous proposer aujourd’hui 15 h ou demain 8 h. Le plombier vérifiera les éléments et vous donnera le prix avant de commencer.', 'Thanks. I can offer today at 3 p.m. or tomorrow at 8 a.m. The plumber will check the elements and give you the price before starting.', 37)] },
        { contact: 0, channel: 'webchat', unread: true, messages: [
            m('client', 'Mon évier de cuisine se vide super lentement, combien pour un débouchage?', 'My kitchen sink drains really slowly, how much for drain cleaning?', 95),
            m('ai', 'Le prix dépend de l’endroit du bouchon; le plombier vous le confirme avant de commencer. Voulez-vous une visite demain matin?', 'The price depends on where the clog is; the plumber confirms it before starting. Would you like a visit tomorrow morning?', 94),
            m('client', 'Oui, demain matin c’est parfait.', 'Yes, tomorrow morning is perfect.', 90)] },
        { contact: 2, channel: 'messenger', unread: false, messages: [
            m('client', 'Mon assureur exige un clapet antiretour. Vous en installez?', 'My insurer requires a backwater valve. Do you install them?', 60 * 20),
            m('ai', 'Oui! Nous installons et inspectons les clapets, avec une facture qui décrit les travaux pour votre assureur. Votre sous-sol est-il fini?', 'Yes! We install and inspect backwater valves, with an invoice describing the work for your insurer. Is your basement finished?', 60 * 20 - 1),
            m('client', 'Oui, plancher de céramique.', 'Yes, ceramic tile floor.', 60 * 19),
            m('team', 'Bonjour, ici Martin. Je peux passer jeudi pour voir le drain principal et vous donner le prix.', 'Hi, Mike here. I can come by Thursday to look at the main line and give you the price.', 60 * 18)] },
        { contact: 4, channel: 'email', unread: false, messages: [
            m('client', 'Notre pompe de puisard fait un bruit de claquement. On voudrait aussi une pompe de secours.', 'Our sump pump makes a clanking noise. We would also like a battery backup.', 60 * 30),
            m('team', 'Merci pour votre message. Nous pouvons vérifier la pompe et installer un secours à batterie le même jour. Mardi 8 h vous convient?', 'Thanks for your message. We can check the pump and install a battery backup the same day. Does Tuesday at 8 a.m. work?', 60 * 28),
            m('client', 'Parfait, à mardi.', 'Perfect, see you Tuesday.', 60 * 27)] },
        { contact: 6, channel: 'instagram', unread: true, messages: [
            m('client', 'Le drain du sous-sol refoule quand il pleut, c’est grave?', 'The basement drain backs up when it rains, is that serious?', 180),
            m('ai', 'Ça mérite une vérification rapide : la cause peut être un bouchon ou l’égout qui refoule. Je vous réserve une visite aujourd’hui 10 h 30?', 'It is worth a quick check: it can be a clog or the sewer backing up. Shall I book a visit today at 10:30?', 179),
            m('client', 'Oui merci!', 'Yes please!', 175)] },
        { contact: 10, channel: 'whatsapp', unread: false, messages: [
            m('team', 'Bonjour, avez-vous eu le temps de regarder la soumission pour le chauffe-eau instantané?', 'Hi, did you have time to look at the quote for the tankless water heater?', 60 * 26),
            m('client', 'Oui, ça me convient. Quand pourriez-vous l’installer?', 'Yes, it works for me. When could you install it?', 60 * 24),
            m('team', 'La semaine prochaine, lundi à 8 h. Je vous envoie la confirmation.', 'Next week, Monday at 8 a.m. I will send you the confirmation.', 60 * 23)] },
        { contact: 3, channel: 'sms', unread: false, messages: [
            m('client', 'Ma toilette coule sans arrêt, ça gaspille de l’eau…', 'My toilet keeps running, it wastes water…', 60 * 8),
            m('ai', 'C’est souvent le clapet ou le flotteur, une réparation rapide. Je vous propose après-demain 13 h?', 'It is often the flapper or the fill valve, a quick repair. How about the day after tomorrow at 1 p.m.?', 60 * 8 - 1),
            m('client', 'Ok pour 13 h.', '1 p.m. works.', 60 * 7)] }
    ];
    return {
        lang: fr ? 'fr' : 'en', stages, team, agentName: X('Léa', 'Lily'),
        terms: { contact: 'Customer', contact_fr: 'Client', contacts: 'Customers', contacts_fr: 'Clients', deal: 'Job', deal_fr: 'Travail', pipeline: 'Requests', pipeline_fr: 'Demandes', appointment: 'Service call', appointment_fr: 'Visite', appointments: 'Service calls', appointments_fr: 'Visites' },
        contacts, events, conversations, version: 1, master: 'plumber'
    };
}

export function plumberPreset({ lang = 'fr', lang2 = 'fr', name = '', us = false } = {}) {
    const ES = lang2 === 'es';
    const T = (en, fr, es) => ({ en, x: ES ? (es ?? en) : (fr ?? en) });
    const f = (key, v) => ({ [key]: v.en, [`${key}_fr`]: v.x });

    const imgOf = (k) => `${IMG}/plumber-${k}.webp`;
    const services = SERVICE_PAGES.map(p => ({
        ...f('title', T(p.en.title, p.fr.title, p.es.title)),
        ...f('description', T(p.en.heroSubhead, p.fr.heroSubhead, p.es.heroSubhead)),
        price: '', image: imgOf(p.img)
    }));

    const page = (id, slug, en, fr, es, sections, extra = {}) => ({ id, slug, ...f('title', T(en, fr, es)), ...f('navLabel', T(en, fr, es)), isHome: slug === '', showInNav: true, heroImage: '', heroImageOpacity: 40, sections, ...extra });
    const svcPages = SERVICE_PAGES.map((p, i) => {
        const x = ES ? p.es : p.fr;
        const pair = (k) => p.en[k].map((v, j) => ({ title: v.title, title_fr: x[k][j]?.title || '', text: v.text, text_fr: x[k][j]?.text || '' }));
        return { id: `pl-svc-${i + 1}`, slug: p.slug, type: 'service', service: p.en.title, isHome: false, showInNav: !!p.nav, heroImage: '', heroImageOpacity: 40, sections: ['reviews', 'contact'],
            title: p.en.title, title_fr: x.title, navLabel: p.en.navLabel, navLabel_fr: x.navLabel, heroHeadline: p.en.heroHeadline, heroHeadline_fr: x.heroHeadline,
            heroSubhead: p.en.heroSubhead, heroSubhead_fr: x.heroSubhead, content: p.en.content, content_fr: x.content, points: pair('points'), steps: pair('steps'), faq: pair('faq') };
    });
    // The 4 pages of the offer: Home, main service (in the menu), About, Contact; the other service pages open from their card
    const pages = [
        page('pl-home', '', 'Home', 'Accueil', 'Inicio', ['hero', 'services', 'about', 'reviews', 'contact']),
        svcPages[0],
        page('pl-about', 'about', 'About', 'À propos', 'Nosotros', ['about', 'reviews', 'contact'], { ...f('heroHeadline', T(`About ${name || 'us'}`.trim(), 'À propos', 'Nosotros')) }),
        page('pl-contact', 'contact', 'Contact', 'Contact', 'Contacto', ['contact'], { ...f('heroHeadline', T('Contact us', 'Nous joindre', 'Contáctenos')) }),
        ...svcPages.slice(1)
    ];

    // Same sample reviews on every plumber demo: sample: true → the site shows 'Simulated review' and no average rating
    const rv = (author, en, fr, es, role) => ({ author, rating: 5, sample: true, ...f('quote', T(en, fr, es)), ...f('role', role) });
    const reviews = [
        rv('Sophie G.', 'No hot water on a Sunday morning. They came the same day, explained everything and gave us the price before starting.', 'Plus d’eau chaude un dimanche matin. Ils sont venus le jour même, ont tout expliqué et nous ont donné le prix avant de commencer.', 'Sin agua caliente un domingo por la mañana. Vinieron el mismo día, explicaron todo y nos dieron el precio antes de empezar.', T('Water heater', 'Chauffe-eau', 'Calentador')),
        rv('Marc T.', 'Our floor drain backed up after a storm. Cleared in an hour, and the camera showed us the roots causing it.', 'Notre drain de plancher a refoulé après un orage. Débouché en une heure, et la caméra nous a montré les racines en cause.', 'Nuestro drenaje de piso se regresó tras una tormenta. Destapado en una hora, y la cámara nos mostró las raíces que lo causaban.', T('Drain cleaning', 'Débouchage', 'Destape')),
        rv('Nadia R.', 'They installed our backwater valve cleanly and gave us an invoice our insurer accepted right away.', 'Ils ont installé notre clapet antiretour proprement et nous ont remis une facture que notre assureur a acceptée tout de suite.', 'Instalaron nuestra válvula antirretorno con limpieza y nos dieron una factura que la aseguradora aceptó de inmediato.', T('Backflow valve', 'Clapet antiretour', 'Válvula antirretorno')),
        rv('Éric B.', 'On time, floors protected, and everything cleaned up when they left. Rare enough to say it.', 'À l’heure, planchers protégés et tout nettoyé à leur départ. C’est assez rare pour le dire.', 'Puntuales, pisos protegidos y todo limpio al irse. Es tan raro que vale la pena decirlo.', T('Bathroom renovation', 'Rénovation de salle de bain', 'Remodelación de baño')),
        rv('Chloé P.', 'New sump pump with a battery backup before the spring thaw. They tested it in front of us. Peace of mind.', 'Nouvelle pompe de puisard avec secours à batterie avant la fonte des neiges. Testée devant nous. L’esprit tranquille.', 'Bomba de sumidero nueva con respaldo de batería antes de las lluvias. La probaron frente a nosotros. Tranquilidad total.', T('Sump pump', 'Pompe de puisard', 'Bomba de sumidero'))
    ];

    // RBQ licence and CMMTQ membership are Quebec's: other provinces and the USA get the generic wording
    const lic = us || lang !== 'fr' ? T('Licensed & insured', 'Licencié et assuré', 'Con licencia y seguro') : T('Licensed (RBQ) and CMMTQ member', 'Licence RBQ et membre de la CMMTQ', 'Con licencia RBQ y miembro de la CMMTQ');
    const copy = {
        ...f('svcEyebrow', T('Our services', 'Nos services', 'Nuestros servicios')),
        ...f('svcTitle', T('Plumbing done right, priced up front', 'Une plomberie bien faite, au prix annoncé', 'Plomería bien hecha, con precio por adelantado')),
        ...f('svcSub', T('Repairs, installations and emergencies for homes in our area.', 'Réparations, installations et urgences pour les maisons de notre secteur.', 'Reparaciones, instalaciones y emergencias para hogares de nuestra zona.')),
        ...f('aboutEyebrow', T('Who we are', 'Qui nous sommes', 'Quiénes somos')),
        ...f('revEyebrow', T('Customer reviews', 'Avis de clients', 'Opiniones de clientes')),
        ...f('revTitle', T('What our customers say', 'Ce que nos clients disent', 'Lo que dicen nuestros clientes')),
        ...f('ctEyebrow', T('Contact', 'Contact', 'Contacto')),
        ...f('ctTitle', T('A plumbing problem? Tell us', 'Un problème de plomberie? Écrivez-nous', '¿Un problema de plomería? Cuéntenos')),
        ...f('ctSub', T('For a leak or a backup, call us: we tell you right away when a plumber can be there.', 'Pour une fuite ou un refoulement, appelez-nous : nous vous disons tout de suite quand un plombier peut passer.', 'Para una fuga o un regreso de agua, llámenos: le decimos enseguida cuándo puede llegar un plomero.')),
        ...f('formTitle', T('Request a plumber', 'Demander un plombier', 'Solicitar un plomero')),
        ...f('formSub', T('We reply the same business day.', 'Réponse le jour ouvrable même.', 'Respondemos el mismo día hábil.')),
        highlights: [lic.en, 'Price given before starting', 'Clean, guaranteed work', 'Emergencies: call us'],
        highlights_fr: ES ? [lic.x, 'Precio antes de empezar', 'Trabajo limpio y garantizado', 'Emergencias: llámenos'] : [lic.x, 'Le prix avant de commencer', 'Travail propre et garanti', 'Urgence : appelez-nous']
    };

    return {
        pages, services, copy, reviews,
        ...f('heroHeadline', T('A leak? A clog? We’re on our way.', 'Une fuite? Un bouchon? On arrive.', '¿Una fuga? ¿Un atasco? Vamos para allá.')),
        ...f('heroSubhead', T('Licensed plumbers, the price before we start, and clean work.', 'Des plombiers certifiés, le prix avant de commencer et un travail propre.', 'Plomeros con licencia, el precio antes de empezar y un trabajo limpio.')),
        ...f('heroCta', T('Request a plumber', 'Demander un plombier', 'Solicitar un plomero')),
        ...f('aboutText', T(
            `${name || 'Our team'} takes care of the plumbing of homes in our area: repairs, water heaters, drains, sump pumps and backflow valves.\nWe arrive on time, explain what we see, give the price before starting and leave the place clean.`,
            `${name || 'Notre équipe'} s’occupe de la plomberie des maisons de notre secteur : réparations, chauffe-eau, débouchage, pompes de puisard et clapets antiretour.\nNous arrivons à l’heure, expliquons ce que nous voyons, donnons le prix avant de commencer et laissons les lieux propres.`,
            `${name || 'Nuestro equipo'} se encarga de la plomería de los hogares de nuestra zona: reparaciones, calentadores, drenajes, bombas de sumidero y válvulas antirretorno.\nLlegamos a tiempo, explicamos lo que vemos, damos el precio antes de empezar y dejamos todo limpio.`)),
        ...f('hours', T('Mon–Fri, 7 am–5 pm\nEmergencies: call us', 'Lun–ven, 7 h–17 h\nUrgences : appelez-nous', 'Lun–vie, 7 a. m.–5 p. m.\nEmergencias: llámenos')),
        // Full-width hero photo ("Classique immersif", the only design); the plumber stands in the right part of the photo
        designs: [{ hero: 'classic-immersive', params: { focus: { x: 68, y: 50 } } }],
        style: 'immersive', theme: 'full', heroImage: imgOf('hero'), aboutImage: imgOf('about'),
        headingFont: 'intertight', primaryColor: '#1E5AA8', secondaryColor: '#0F1B2D', bgColor: '#F6F8FB', btnRadius: 8, cardRadius: 14, imgRadius: 14,
        industry: lang === 'fr' ? 'plombier' : 'plumber',
        erp: erpData(lang === 'fr' ? 'fr' : 'en', us ? '512' : (lang === 'fr' ? '418' : '613'))
    };
}

/**
 * A demo turned into a plumber demo. Keeps what the demo has; adds the services / copy / hero texts / ERP data only
 * where the demo has none. pages: replace its pages with the plumber pages (else only when it has none).
 */
export function applyPlumberTemplate(demo, { pages = false, copy = false } = {}) {
    const d = { ...(demo || {}) };
    const us = d.lang2 === 'es';
    const P = plumberPreset({ lang: d.lang === 'fr' ? 'fr' : 'en', lang2: us ? 'es' : 'fr', name: d.clinicName || '', us });
    const empty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
    if (pages || empty(d.pages)) d.pages = P.pages;
    if (empty((d.services || []).filter(s => s && (s.title || s.title_fr)))) d.services = P.services;
    if (empty((d.reviews || []).filter(r => r && r.author))) d.reviews = P.reviews;
    d.copy = copy ? { ...(d.copy || {}), ...P.copy } : { ...P.copy, ...(d.copy || {}) };
    if (!d.erp?.contacts?.length) d.erp = P.erp;
    d.style = 'immersive'; d.theme = 'full';
    if ((d.heroImage || P.heroImage) === P.heroImage && !(d.designs || []).some(x => x && x.hero === 'classic-immersive')) d.designs = P.designs;
    ['heroHeadline', 'heroHeadline_fr', 'heroSubhead', 'heroSubhead_fr', 'heroCta', 'heroCta_fr', 'aboutText', 'aboutText_fr', 'hours', 'hours_fr', 'heroImage', 'aboutImage', 'headingFont', 'primaryColor', 'secondaryColor', 'bgColor', 'industry'].forEach(k => { if (empty(d[k])) d[k] = P[k]; });
    ['btnRadius', 'cardRadius', 'imgRadius'].forEach(k => { if (d[k] === undefined || d[k] === null || d[k] === '') d[k] = P[k]; });
    return d;
}
