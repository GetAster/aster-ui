import { createMessages, createRegionalFormats } from "@getaster/elements";
import { signal } from "@preact/signals-core";
import { eastAsianMessages } from "./mail-east-asian-messages.js";

export const languages = [
  { value: "en", label: "English" }, { value: "fr", label: "Français" },
  { value: "de", label: "Deutsch" }, { value: "it", label: "Italiano" },
  { value: "es", label: "Español" }, { value: "ar", label: "العربية" },
  { value: "zh-Hans", label: "简体中文" }, { value: "ja", label: "日本語" },
];
export function languageOptions(current) {
  const names = new Intl.DisplayNames(current, { type: "language" });
  return languages.map(({ value, label }) => {
    const translated = names.of(value);
    return { value, label: value === current || !translated || translated === label ? label : `${label} (${translated})` };
  });
}

const regions = { en: "en-GB", fr: "fr-FR", de: "de-DE", it: "it-IT", es: "es-ES", ar: "ar-EG", "zh-Hans": "zh-CN", ja: "ja-JP" };
const baseLanguages = ["fr", "de", "it", "es", "ar"];
const eastAsianLanguages = ["zh-Hans", "ja"];
const params = new URLSearchParams(globalThis.location?.search);
const requested = params.get("language") ?? "en";
export const language = signal(Object.hasOwn(regions, requested) ? requested : "en");
export const regional = createRegionalFormats({
  defaults: { locale: /^(de-DE|ar-EG)$/.test(params.get("locale") ?? "") ? params.get("locale") : regions[language.peek()] },
});
export const regionFor = lang => regions[lang];

const strings = {
  "Inbox": ["Boîte de réception", "Posteingang", "Posta in arrivo", "Bandeja de entrada", "الوارد"],
  "Sent": ["Envoyés", "Gesendet", "Inviati", "Enviados", "المرسلة"],
  "Drafts": ["Brouillons", "Entwürfe", "Bozze", "Borradores", "المسودات"],
  "Archive": ["Archives", "Archiv", "Archivio", "Archivo", "الأرشيف"],
  "New message": ["Nouveau message", "Neue Nachricht", "Nuovo messaggio", "Nuevo mensaje", "رسالة جديدة"],
  "Mail workspace": ["Espace de messagerie", "E-Mail-Arbeitsbereich", "Area di posta", "Área de correo", "مساحة البريد"],
  "Mail folders": ["Dossiers de courrier", "E-Mail-Ordner", "Cartelle di posta", "Carpetas de correo", "مجلدات البريد"],
  "Mail actions": ["Actions de messagerie", "E-Mail-Aktionen", "Azioni di posta", "Acciones de correo", "إجراءات البريد"],
  "Message list": ["Liste des messages", "Nachrichtenliste", "Elenco messaggi", "Lista de mensajes", "قائمة الرسائل"],
  "Messages in the selected folder": ["Messages du dossier sélectionné", "Nachrichten im ausgewählten Ordner", "Messaggi nella cartella selezionata", "Mensajes de la carpeta seleccionada", "رسائل المجلد المحدد"],
  "Reading pane": ["Volet de lecture", "Lesebereich", "Riquadro di lettura", "Panel de lectura", "جزء القراءة"],
  "Open messages and drafts": ["Messages et brouillons ouverts", "Offene Nachrichten und Entwürfe", "Messaggi e bozze aperti", "Mensajes y borradores abiertos", "الرسائل والمسودات المفتوحة"],
  "Open selected": ["Ouvrir la sélection", "Auswahl öffnen", "Apri selezione", "Abrir selección", "فتح المحدد"],
  "Mark read": ["Marquer comme lu", "Als gelesen markieren", "Segna come letto", "Marcar como leído", "وضع علامة مقروء"],
  "Mark unread": ["Marquer comme non lu", "Als ungelesen markieren", "Segna come non letto", "Marcar como no leído", "وضع علامة غير مقروء"],
  "Toggle star": ["Basculer le suivi", "Markierung umschalten", "Attiva o disattiva la stella", "Cambiar destacado", "تبديل النجمة"],
  "Refresh mail": ["Actualiser", "E-Mails aktualisieren", "Aggiorna posta", "Actualizar correo", "تحديث البريد"],
  "Unread": ["Non lus", "Ungelesen", "Non letti", "No leídos", "غير مقروءة"],
  "Starred": ["Suivis", "Markiert", "Speciali", "Destacados", "المميزة بنجمة"],
  "All": ["Tous", "Alle", "Tutti", "Todos", "الكل"],
  "Filter messages": ["Filtrer les messages", "Nachrichten filtern", "Filtra messaggi", "Filtrar mensajes", "تصفية الرسائل"],
  "Search this folder": ["Rechercher dans ce dossier", "Diesen Ordner durchsuchen", "Cerca in questa cartella", "Buscar en esta carpeta", "البحث في هذا المجلد"],
  "From": ["De", "Von", "Da", "De", "من"],
  "To": ["À", "An", "A", "Para", "إلى"],
  "Cc": ["Cc", "Cc", "Cc", "Cc", "نسخة إلى"],
  "Subject": ["Objet", "Betreff", "Oggetto", "Asunto", "الموضوع"],
  "Received": ["Reçu", "Empfangen", "Ricevuto", "Recibido", "تاريخ الاستلام"],
  "Message": ["Message", "Nachricht", "Messaggio", "Mensaje", "الرسالة"],
  "Compose message": ["Rédiger un message", "Nachricht verfassen", "Scrivi messaggio", "Redactar mensaje", "كتابة رسالة"],
  "Back to messages": ["Retour aux messages", "Zurück zu den Nachrichten", "Torna ai messaggi", "Volver a los mensajes", "العودة إلى الرسائل"],
  "Resize message list": ["Redimensionner la liste", "Größe der Nachrichtenliste ändern", "Ridimensiona elenco messaggi", "Cambiar tamaño de la lista", "تغيير حجم قائمة الرسائل"],
  "Select a message to read": ["Sélectionnez un message à lire", "Nachricht zum Lesen auswählen", "Seleziona un messaggio da leggere", "Selecciona un mensaje para leer", "اختر رسالة لقراءتها"],
  "Double-click or press Enter to keep a message open in a tab.": ["Double-cliquez ou appuyez sur Entrée pour garder le message ouvert dans un onglet.", "Mit Doppelklick oder Eingabetaste bleibt die Nachricht in einem Tab geöffnet.", "Fai doppio clic o premi Invio per tenere aperto il messaggio in una scheda.", "Haz doble clic o pulsa Intro para mantener el mensaje abierto en una pestaña.", "انقر مرتين أو اضغط على مفتاح الإدخال لإبقاء الرسالة مفتوحة في علامة تبويب."],
  "Attachments": ["Pièces jointes", "Anhänge", "Allegati", "Archivos adjuntos", "المرفقات"],
  "Attach a file": ["Joindre un fichier", "Datei anhängen", "Allega un file", "Adjuntar un archivo", "إرفاق ملف"],
  "Preview {name}": ["Aperçu de {name}", "Vorschau für {name}", "Anteprima di {name}", "Vista previa de {name}", "معاينة {name}"],
  "Preview": ["Aperçu", "Vorschau", "Anteprima", "Vista previa", "معاينة"],
  "Quick preview": ["Aperçu rapide", "Schnellvorschau", "Anteprima rapida", "Vista rápida", "معاينة سريعة"],
  "More actions for {name}": ["Plus d’actions pour {name}", "Weitere Aktionen für {name}", "Altre azioni per {name}", "Más acciones para {name}", "مزيد من الإجراءات لملف {name}"],
  "Download": ["Télécharger", "Herunterladen", "Scarica", "Descargar", "تنزيل"],
  "Download {name}": ["Télécharger {name}", "{name} herunterladen", "Scarica {name}", "Descargar {name}", "تنزيل {name}"],
  "Render PDF here": ["Afficher le PDF ici", "PDF hier anzeigen", "Mostra PDF qui", "Mostrar PDF aquí", "عرض PDF هنا"],
  "Sheet": ["Feuille", "Tabellenblatt", "Foglio", "Hoja", "ورقة"],
  "Loading preview…": ["Chargement de l’aperçu…", "Vorschau wird geladen…", "Caricamento anteprima…", "Cargando vista previa…", "جارٍ تحميل المعاينة…"],
  "No cells to display.": ["Aucune cellule à afficher.", "Keine Zellen zur Anzeige.", "Nessuna cella da visualizzare.", "No hay celdas para mostrar.", "لا توجد خلايا لعرضها."],
  "Workbook chart": ["Graphique du classeur", "Diagramm der Arbeitsmappe", "Grafico della cartella di lavoro", "Gráfico del libro", "مخطط المصنف"],
  "Chart data": ["Données du graphique", "Diagrammdaten", "Dati del grafico", "Datos del gráfico", "بيانات المخطط"],
  "Category": ["Catégorie", "Kategorie", "Categoria", "Categoría", "الفئة"],
  "Previous slide": ["Diapositive précédente", "Vorherige Folie", "Diapositiva precedente", "Diapositiva anterior", "الشريحة السابقة"],
  "Next slide": ["Diapositive suivante", "Nächste Folie", "Diapositiva successiva", "Diapositiva siguiente", "الشريحة التالية"],
  "Choose slide": ["Choisir une diapositive", "Folie auswählen", "Scegli diapositiva", "Elegir diapositiva", "اختر الشريحة"],
  "Choose page": ["Choisir une page", "Seite auswählen", "Scegli pagina", "Elegir página", "اختر الصفحة"],
  "No matching pages": ["Aucune page correspondante", "Keine passenden Seiten", "Nessuna pagina corrispondente", "No hay páginas coincidentes", "لا توجد صفحات مطابقة"],
  "Page {page}": ["Page {page}", "Seite {page}", "Pagina {page}", "Página {page}", "الصفحة {page}"],
  "Page {page} of {count}": ["Page {page} sur {count}", "Seite {page} von {count}", "Pagina {page} di {count}", "Página {page} de {count}", "الصفحة {page} من {count}"],
  "Previous page": ["Page précédente", "Vorherige Seite", "Pagina precedente", "Página anterior", "الصفحة السابقة"],
  "Next page": ["Page suivante", "Nächste Seite", "Pagina successiva", "Página siguiente", "الصفحة التالية"],
  "This page could not be previewed. You can still download the document.": ["Impossible d’afficher l’aperçu de cette page. Vous pouvez toujours télécharger le document.", "Für diese Seite ist keine Vorschau möglich. Sie können das Dokument weiterhin herunterladen.", "Impossibile visualizzare l’anteprima di questa pagina. Puoi comunque scaricare il documento.", "No se puede previsualizar esta página. Aún puedes descargar el documento.", "تعذّرت معاينة هذه الصفحة. لا يزال بإمكانك تنزيل المستند."],
  "This document needs fonts that are not available. You can still download it.": ["Ce document nécessite des polices indisponibles. Vous pouvez toujours le télécharger.", "Dieses Dokument benötigt Schriftarten, die nicht verfügbar sind. Sie können es weiterhin herunterladen.", "Questo documento richiede caratteri non disponibili. Puoi comunque scaricarlo.", "Este documento necesita fuentes que no están disponibles. Aún puedes descargarlo.", "يحتاج هذا المستند إلى خطوط غير متوفرة. لا يزال بإمكانك تنزيله."],
  "No matching slides": ["Aucune diapositive correspondante", "Keine passenden Folien", "Nessuna diapositiva corrispondente", "No hay diapositivas coincidentes", "لا توجد شرائح مطابقة"],
  "Slide {page}": ["Diapositive {page}", "Folie {page}", "Diapositiva {page}", "Diapositiva {page}", "الشريحة {page}"],
  "{page} · {title}": ["{page} · {title}", "{page} · {title}", "{page} · {title}", "{page} · {title}", "{page} · {title}"],
  "This slide could not be previewed. You can still download the presentation.": ["Impossible de prévisualiser cette diapositive. Vous pouvez toujours télécharger la présentation.", "Diese Folie konnte nicht angezeigt werden. Sie können die Präsentation weiterhin herunterladen.", "Impossibile visualizzare questa diapositiva. Puoi comunque scaricare la presentazione.", "No se pudo previsualizar esta diapositiva. Puedes descargar la presentación.", "تعذرت معاينة هذه الشريحة. لا يزال بإمكانك تنزيل العرض التقديمي."],
  "This presentation needs fonts that are not available. You can still download it.": ["Cette présentation nécessite des polices indisponibles. Vous pouvez toujours la télécharger.", "Diese Präsentation benötigt nicht verfügbare Schriftarten. Sie können sie weiterhin herunterladen.", "Questa presentazione richiede caratteri non disponibili. Puoi comunque scaricarla.", "Esta presentación requiere fuentes que no están disponibles. Puedes descargarla.", "يتطلب هذا العرض خطوطًا غير متاحة. لا يزال بإمكانك تنزيله."],
  "Slide {page} of {count}": ["Diapositive {page} sur {count}", "Folie {page} von {count}", "Diapositiva {page} di {count}", "Diapositiva {page} de {count}", "الشريحة {page} من {count}"],
  "Slide {page} of {count}: {title}": ["Diapositive {page} sur {count} : {title}", "Folie {page} von {count}: {title}", "Diapositiva {page} di {count}: {title}", "Diapositiva {page} de {count}: {title}", "الشريحة {page} من {count}: {title}"],
  "Some charts exceed the preview limits.": ["Certains graphiques dépassent les limites de l’aperçu.", "Einige Diagramme überschreiten die Vorschaugrenzen.", "Alcuni grafici superano i limiti dell’anteprima.", "Algunos gráficos exceden los límites de la vista previa.", "تتجاوز بعض المخططات حدود المعاينة."],
  "Some formula results are unavailable in this preview. Download the workbook and open it in Excel to recalculate.": ["Certains résultats de formules ne sont pas disponibles dans cet aperçu. Téléchargez le classeur et ouvrez-le dans Excel pour le recalculer.", "Einige Formelergebnisse sind in dieser Vorschau nicht verfügbar. Laden Sie die Arbeitsmappe herunter und öffnen Sie sie zum Neuberechnen in Excel."],
  "Some pictures, shapes or formatting are missing or simplified.": ["Des images, des formes ou des mises en forme sont absentes ou simplifiées.", "Einige Bilder, Formen oder Formatierungen fehlen oder sind vereinfacht.", "Alcune immagini, forme o formattazioni mancano o sono semplificate.", "Faltan imágenes, formas o formatos, o están simplificados.", "بعض الصور أو الأشكال أو التنسيقات مفقودة أو مبسّطة."],
  "Icon {step} of {count}": ["Icône {step} sur {count}", "Symbol {step} von {count}", "Icona {step} di {count}", "Icono {step} de {count}", "الرمز {step} من {count}"],
  "This attachment could not be previewed. You can still download it.": ["Impossible d’afficher cet aperçu. Vous pouvez télécharger le fichier.", "Diese Anlage kann nicht angezeigt werden. Sie können sie herunterladen.", "Impossibile mostrare l’anteprima. Puoi scaricare il file.", "No se pudo mostrar la vista previa. Puedes descargar el archivo.", "تعذّرت معاينة المرفق. يمكنك تنزيله."],
  "Showing a limited range of rows and columns.": ["Affichage d’une partie des lignes et colonnes.", "Ein Teil der Zeilen und Spalten wird angezeigt.", "È visualizzata una parte delle righe e colonne.", "Se muestra una parte de las filas y columnas.", "يتم عرض نطاق محدود من الصفوف والأعمدة."],
  "Show quoted history ({count})": ["Afficher les messages cités ({count})", "Zitierte Nachrichten anzeigen ({count})", "Mostra messaggi citati ({count})", "Mostrar mensajes citados ({count})", "عرض الرسائل المقتبسة ({count})"],
  "Reply": ["Répondre", "Antworten", "Rispondi", "Responder", "رد"],
  "Reply all": ["Répondre à tous", "Allen antworten", "Rispondi a tutti", "Responder a todos", "رد على الكل"],
  "Forward": ["Transférer", "Weiterleiten", "Inoltra", "Reenviar", "إعادة توجيه"],
  "Send message": ["Envoyer le message", "Nachricht senden", "Invia messaggio", "Enviar mensaje", "إرسال الرسالة"],
  "Continue draft": ["Continuer le brouillon", "Entwurf fortsetzen", "Continua la bozza", "Continuar borrador", "متابعة المسودة"],
  "Saved for this session": ["Gardés pour cette session", "Für diese Sitzung gespeichert", "Salvate per questa sessione", "Guardados para esta sesión", "محفوظة لهذه الجلسة"],
  "Draft retained in this session": ["Brouillon conservé dans cette session", "Entwurf in dieser Sitzung gespeichert", "Bozza conservata in questa sessione", "Borrador conservado en esta sesión", "تم الاحتفاظ بالمسودة في هذه الجلسة"],
  "No messages match. Clear search or choose All.": ["Aucun résultat. Effacez la recherche ou choisissez Tous.", "Keine Treffer. Suche löschen oder Alle wählen.", "Nessun risultato. Cancella la ricerca o scegli Tutti.", "Sin resultados. Borra la búsqueda o elige Todos.", "لا توجد نتائج. امسح البحث أو اختر الكل."],
  "This folder is empty.": ["Ce dossier est vide.", "Dieser Ordner ist leer.", "Questa cartella è vuota.", "Esta carpeta está vacía.", "هذا المجلد فارغ."],
  "Theme": ["Thème", "Design", "Tema", "Tema", "السمة"],
  "Theme: {name}": ["Thème : {name}", "Design: {name}", "Tema: {name}", "Tema: {name}", "السمة: {name}"],
  "Language": ["Langue", "Sprache", "Lingua", "Idioma", "اللغة"],
  "Dim": ["Tamisé", "Gedimmt", "Attenuato", "Tenue", "خافت"],
  "Demo controls": ["Commandes de démonstration", "Demo-Steuerung", "Controlli demo", "Controles de demostración", "عناصر التحكم في العرض"],
  "Try again": ["Réessayer", "Erneut versuchen", "Riprova", "Reintentar", "إعادة المحاولة"],
  "Dismiss": ["Fermer", "Schließen", "Chiudi", "Cerrar", "إغلاق"],
  "Sort": ["Trier", "Sortieren", "Ordina", "Ordenar", "فرز"],
  "Filter": ["Filtrer", "Filtern", "Filtra", "Filtrar", "تصفية"],
  "Filters": ["Filtres", "Filter", "Filtri", "Filtros", "عوامل التصفية"],
  "{field} column options": ["Options de la colonne {field}", "Spaltenoptionen für {field}", "Opzioni della colonna {field}", "Opciones de la columna {field}", "خيارات عمود {field}"],
  "Scroll tabs backward": ["Faire défiler les onglets vers l’arrière", "Registerkarten rückwärts scrollen", "Scorri schede indietro", "Desplazar pestañas hacia atrás", "تمرير علامات التبويب للخلف"],
  "Scroll tabs forward": ["Faire défiler les onglets vers l’avant", "Registerkarten vorwärts scrollen", "Scorri schede avanti", "Desplazar pestañas hacia delante", "تمرير علامات التبويب للأمام"],
  "Close {label}": ["Fermer {label}", "{label} schließen", "Chiudi {label}", "Cerrar {label}", "إغلاق {label}"],
  "Advanced filter": ["Filtre avancé", "Erweiterter Filter", "Filtro avanzato", "Filtro avanzado", "تصفية متقدمة"],
  "Columns": ["Colonnes", "Spalten", "Colonne", "Columnas", "الأعمدة"],
  "Close": ["Fermer", "Schließen", "Chiudi", "Cerrar", "إغلاق"],
  "Bold": ["Gras", "Fett", "Grassetto", "Negrita", "غامق"],
  "Italic": ["Italique", "Kursiv", "Corsivo", "Cursiva", "مائل"],
  "Insert or edit image": ["Insérer ou modifier une image", "Bild einfügen oder bearbeiten", "Inserisci o modifica immagine", "Insertar o editar imagen", "إدراج صورة أو تحريرها"],
  "Insert or edit link": ["Insérer ou modifier un lien", "Link einfügen oder bearbeiten", "Inserisci o modifica collegamento", "Insertar o editar enlace", "إدراج رابط أو تحريره"],
  "{count} rows": ["{count} lignes", "{count} Zeilen", "{count} righe", "{count} filas", "{count} صفوف"],
  "Select {name}": ["Sélectionner {name}", "{name} auswählen", "Seleziona {name}", "Seleccionar {name}", "تحديد {name}"],
  "Deselect {name}": ["Désélectionner {name}", "{name} abwählen", "Deseleziona {name}", "Deseleccionar {name}", "إلغاء تحديد {name}"],
  "Text formatting": ["Mise en forme du texte", "Textformatierung", "Formattazione del testo", "Formato del texto", "تنسيق النص"],
  "Undo": ["Annuler", "Rückgängig", "Annulla", "Deshacer", "تراجع"],
  "Redo": ["Rétablir", "Wiederholen", "Ripristina", "Rehacer", "إعادة"],
  "Strikethrough": ["Barré", "Durchgestrichen", "Barrato", "Tachado", "يتوسطه خط"],
  "Bulleted list": ["Liste à puces", "Aufzählung", "Elenco puntato", "Lista con viñetas", "قائمة نقطية"],
  "Numbered list": ["Liste numérotée", "Nummerierte Liste", "Elenco numerato", "Lista numerada", "قائمة مرقمة"],
  "Block quote": ["Citation", "Blockzitat", "Citazione", "Cita en bloque", "اقتباس"],
  "Clear formatting": ["Effacer la mise en forme", "Formatierung löschen", "Cancella formattazione", "Borrar formato", "مسح التنسيق"],
  "Uploading attachment…": ["Chargement de la pièce jointe…", "Anhang wird hochgeladen…", "Caricamento dell’allegato…", "Cargando adjunto…", "جارٍ رفع المرفق…"],
  "Sending message…": ["Envoi du message…", "Nachricht wird gesendet…", "Invio del messaggio…", "Enviando mensaje…", "جارٍ إرسال الرسالة…"],
  "Waiting for sign-in…": ["En attente de connexion…", "Warten auf Anmeldung…", "In attesa di accesso…", "Esperando inicio de sesión…", "بانتظار تسجيل الدخول…"],
  "Message wasn’t sent": ["Le message n’a pas été envoyé", "Nachricht wurde nicht gesendet", "Messaggio non inviato", "No se envió el mensaje", "لم تُرسل الرسالة"],
  "Try sending again": ["Réessayer l’envoi", "Erneut senden", "Riprova a inviare", "Reintentar envío", "إعادة محاولة الإرسال"],
  "Retry upload": ["Réessayer le chargement", "Upload erneut versuchen", "Riprova il caricamento", "Reintentar carga", "إعادة محاولة الرفع"],
  "Retry thread": ["Recharger la conversation", "Unterhaltung erneut laden", "Ricarica conversazione", "Volver a cargar conversación", "إعادة تحميل المحادثة"],
  "Remove {name}": ["Retirer {name}", "{name} entfernen", "Rimuovi {name}", "Quitar {name}", "إزالة {name}"],
  "Remove": ["Retirer", "Entfernen", "Rimuovi", "Quitar", "إزالة"],
  "Messages couldn’t load.": ["Impossible de charger les messages.", "Nachrichten konnten nicht geladen werden.", "Impossibile caricare i messaggi.", "No se pudieron cargar los mensajes.", "تعذّر تحميل الرسائل."],
  "Retry loading messages": ["Recharger les messages", "Nachrichten erneut laden", "Ricarica messaggi", "Volver a cargar mensajes", "إعادة تحميل الرسائل"],
  "Discard this draft?": ["Supprimer ce brouillon ?", "Diesen Entwurf verwerfen?", "Eliminare questa bozza?", "¿Descartar este borrador?", "هل تريد حذف هذه المسودة؟"],
  "Your unsent message will be removed.": ["Votre message non envoyé sera supprimé.", "Die ungesendete Nachricht wird gelöscht.", "Il messaggio non inviato verrà eliminato.", "Se eliminará el mensaje sin enviar.", "ستُحذف رسالتك غير المرسلة."],
  "Keep editing": ["Continuer la rédaction", "Weiter bearbeiten", "Continua a scrivere", "Seguir editando", "متابعة التحرير"],
  "Discard draft": ["Supprimer le brouillon", "Entwurf verwerfen", "Elimina bozza", "Descartar borrador", "حذف المسودة"],
  "Mail refreshed. Open messages and drafts are retained.": ["Messagerie actualisée. Messages ouverts et brouillons conservés.", "E-Mails aktualisiert. Offene Nachrichten und Entwürfe bleiben erhalten.", "Posta aggiornata. Messaggi aperti e bozze conservati.", "Correo actualizado. Se conservan los mensajes abiertos y borradores.", "تم تحديث البريد والاحتفاظ بالرسائل المفتوحة والمسودات."],
  "Selected messages marked as read.": ["Messages sélectionnés marqués comme lus.", "Auswahl als gelesen markiert.", "Messaggi selezionati segnati come letti.", "Mensajes seleccionados marcados como leídos.", "تم وضع علامة مقروء على الرسائل المحددة."],
  "Selected messages marked as unread.": ["Messages sélectionnés marqués comme non lus.", "Auswahl als ungelesen markiert.", "Messaggi selezionati segnati come non letti.", "Mensajes seleccionados marcados como no leídos.", "تم وضع علامة غير مقروء على الرسائل المحددة."],
  "Selected messages moved to Archive.": ["Les messages sélectionnés ont été archivés.", "Auswahl archiviert.", "Messaggi selezionati archiviati.", "Mensajes seleccionados archivados.", "تمت أرشفة الرسائل المحددة."],
  "Stars updated.": ["Suivi mis à jour.", "Markierungen aktualisiert.", "Contrassegni aggiornati.", "Destacados actualizados.", "تم تحديث النجوم."],
  "Message sent to the mock Sent folder.": ["Message envoyé dans le dossier simulé.", "Nachricht im simulierten Ordner Gesendet abgelegt.", "Messaggio inviato nella cartella simulata.", "Mensaje enviado a la carpeta simulada.", "تم إرسال الرسالة إلى مجلد المرسلة التجريبي."],
  "Sign in to continue": ["Connectez-vous pour continuer", "Zum Fortfahren anmelden", "Accedi per continuare", "Inicia sesión para continuar", "سجّل الدخول للمتابعة"],
  "Sign in with a passkey": ["Se connecter avec une clé d’accès", "Mit Passkey anmelden", "Accedi con una passkey", "Inicia sesión con una llave de acceso", "تسجيل الدخول بمفتاح مرور"],
  "Continue with email": ["Continuer avec l’e-mail", "Mit E-Mail fortfahren", "Continua con l’email", "Continuar con correo electrónico", "المتابعة بالبريد الإلكتروني"],
  "Sign in with SSO": ["Se connecter avec SSO", "Mit SSO anmelden", "Accedi con SSO", "Inicia sesión con SSO", "تسجيل الدخول الموحّد"],
  "Cancel sign-in": ["Annuler la connexion", "Anmeldung abbrechen", "Annulla accesso", "Cancelar inicio de sesión", "إلغاء تسجيل الدخول"],
  "Simulate failure": ["Simuler un échec", "Fehler simulieren", "Simula errore", "Simular error", "محاكاة فشل"],
  "Simulate successful sign-in": ["Simuler une connexion réussie", "Erfolgreiche Anmeldung simulieren", "Simula accesso riuscito", "Simular inicio de sesión correcto", "محاكاة تسجيل دخول ناجح"],
  "Other sign-in options": ["Autres options de connexion", "Weitere Anmeldeoptionen", "Altre opzioni di accesso", "Otras opciones de inicio de sesión", "خيارات تسجيل دخول أخرى"],
  "Expire session & refresh": ["Expirer la session et actualiser", "Sitzung ablaufen lassen und aktualisieren", "Fai scadere la sessione e aggiorna", "Expirar sesión y actualizar", "إنهاء الجلسة وتحديث البريد"],
  "Expire session": ["Expirer la session", "Sitzung ablaufen lassen", "Fai scadere la sessione", "Expirar sesión", "إنهاء الجلسة"],
  "Receive sample mail": ["Recevoir un message d’exemple", "Beispielnachricht empfangen", "Ricevi un messaggio di esempio", "Recibir correo de ejemplo", "استلام رسالة تجريبية"],
  "Interrupt next upload": ["Interrompre le prochain chargement", "Nächsten Upload unterbrechen", "Interrompi il prossimo caricamento", "Interrumpir la próxima carga", "إيقاف الرفع التالي"],
  "Refresh every 30 seconds": ["Actualiser toutes les 30 secondes", "Alle 30 Sekunden aktualisieren", "Aggiorna ogni 30 secondi", "Actualizar cada 30 segundos", "التحديث كل ٣٠ ثانية"],
  "Local simulation · No real mail or sign-in requests": ["Simulation locale · Aucun envoi ni connexion réelle", "Lokale Simulation · Kein echter Versand und keine Anmeldung", "Simulazione locale · Nessun invio o accesso reale", "Simulación local · Sin correo ni inicio de sesión real", "محاكاة محلية · لا رسائل أو طلبات دخول حقيقية"],
  "Return to your mail.": ["Revenez à votre messagerie.", "Zurück zu Ihren E-Mails.", "Torna alla tua posta.", "Vuelve a tu correo.", "عُد إلى بريدك."],
  "Your open messages and unsent drafts stay where you left them.": ["Vos messages ouverts et brouillons restent en place.", "Ihre offenen Nachrichten und Entwürfe bleiben erhalten.", "I messaggi aperti e le bozze restano al loro posto.", "Los mensajes abiertos y borradores se conservan.", "تبقى الرسائل المفتوحة والمسودات في مكانها."],
  "Your Aster account": ["Votre compte Aster", "Ihr Aster-Konto", "Il tuo account Aster", "Tu cuenta de Aster", "حسابك في Aster"],
  "Your session expired. Sign in again to finish the waiting operation.": ["Votre session a expiré. Reconnectez-vous pour terminer l’opération en attente.", "Ihre Sitzung ist abgelaufen. Melden Sie sich erneut an, um fortzufahren.", "La sessione è scaduta. Accedi di nuovo per completare l’operazione.", "Tu sesión caducó. Vuelve a entrar para completar la operación.", "انتهت جلستك. سجّل الدخول مجددًا لإكمال العملية المعلّقة."],
  "Simulated sign-in": ["Connexion simulée", "Simulierte Anmeldung", "Accesso simulato", "Inicio de sesión simulado", "تسجيل دخول تجريبي"],
  "Use the button below to simulate a successful sign-in.": ["Utilisez le bouton ci-dessous pour simuler une connexion réussie.", "Verwenden Sie die Schaltfläche unten, um eine erfolgreiche Anmeldung zu simulieren.", "Usa il pulsante qui sotto per simulare un accesso riuscito.", "Usa el botón de abajo para simular un inicio de sesión correcto.", "استخدم الزر أدناه لمحاكاة تسجيل دخول ناجح."],
  "Local simulation. These choices demonstrate where your own login flow connects.": ["Simulation locale. Ces options montrent où se branche votre procédure de connexion.", "Lokale Simulation. Diese Optionen zeigen, wo Ihr eigener Anmeldevorgang eingebunden wird.", "Simulazione locale. Queste opzioni mostrano dove integrare il tuo accesso.", "Simulación local. Estas opciones muestran dónde se conecta tu propio inicio de sesión.", "محاكاة محلية. توضّح هذه الخيارات موضع ربط نظام تسجيل الدخول الخاص بك."],
  "Choose a file smaller than 5 MB.": ["Choisissez un fichier de moins de 5 Mo.", "Wählen Sie eine Datei unter 5 MB.", "Scegli un file più piccolo di 5 MB.", "Elige un archivo de menos de 5 MB.", "اختر ملفًا أصغر من ٥ ميغابايت."],
  "Upload interrupted. Try again.": ["Chargement interrompu. Réessayez.", "Upload unterbrochen. Versuchen Sie es erneut.", "Caricamento interrotto. Riprova.", "Carga interrumpida. Inténtalo de nuevo.", "توقّف الرفع. أعد المحاولة."],
  "This attachment is unavailable.": ["Cette pièce jointe est indisponible.", "Dieser Anhang ist nicht verfügbar.", "Questo allegato non è disponibile.", "Este archivo adjunto no está disponible.", "هذا المرفق غير متاح."],
  "Enter email addresses separated by commas.": ["Séparez les adresses par des virgules.", "Trennen Sie E-Mail-Adressen durch Kommas.", "Separa gli indirizzi email con virgole.", "Separa las direcciones con comas.", "أدخل عناوين البريد الإلكتروني مفصولة بفواصل."],
};

const keyFor = english => `mail.${english}`;
function buildLanguage(framework, onMissing) {
  return createMessages({
    language, defaultLanguage: "en", onMissing,
    load(lang) {
      const eastAsianIndex = eastAsianLanguages.indexOf(lang);
      const messages = eastAsianIndex >= 0 ? eastAsianMessages : strings;
      const index = eastAsianIndex >= 0 ? eastAsianIndex : baseLanguages.indexOf(lang);
      if (index === -1) return undefined;
      return {
        ...Object.fromEntries(Object.entries(framework)
          .filter(([, english]) => typeof english === "string" && Object.hasOwn(messages, english))
          .map(([key, english]) => [key, messages[english][index]])),
        ...Object.fromEntries(Object.entries(messages).map(([english, entries]) => [keyFor(english), entries[index]])),
      };
    },
  });
}

let activeCatalog;
export function installLanguage(framework, onMissing) {
  activeCatalog = buildLanguage(framework, onMissing);
  return activeCatalog;
}
export function text(english, params = {}) {
  if (english === "") return "";
  return activeCatalog?.messages.value?.lookup(keyFor(english), params) ??
    english.replace(/\{(\w+)\}/g, (match, name) => params[name] ?? match);
}
