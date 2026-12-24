// Every sentence in the app. The English is the key. The Urdu is how people in Lahore speak, with common English words kept.
export type Lang='en'|'ur'
export const ur={
 // Home and countdown
 'No gyroscope.':'فون کا گھماؤ نہیں ناپ سکتے۔',
 'Help':'مدد','Hold for 1 second':'ایک سیکنڈ دبائیں','Help. Hold for one second, or tap to confirm.':'مدد۔ ایک سیکنڈ دبائے رکھیں، یا ایک بار دبا کر تصدیق کریں۔',
 'Send help now?':'ابھی مدد بھیجیں؟','You can also hold the button for one second.':'آپ بٹن کو ایک سیکنڈ دبا کر بھی مدد بلا سکتے ہیں۔','Cancel':'رہنے دیں','Send help':'مدد بھیجیں',
 "I'm hurt":'مجھے چوٹ لگی ہے',"I'm ill":'میری طبیعت خراب ہے','Help someone else':'کسی اور کی مدد','Asks for help at once':'فوراً مدد مانگتا ہے',
 'Medical card':'میڈیکل کارڈ','Settings':'سیٹنگز','Demo. No emergency service is connected.':'یہ ڈیمو ہے۔ کوئی اصل ایمرجنسی سروس نہیں جڑی۔',
 'TEST · Drop test':'ٹیسٹ · گرانے کا ٹیسٹ','Cannot save on this phone. Keep the app open.':'فون میں محفوظ نہیں ہو رہا۔ ایپ کھلی رکھیں۔',
 'Protection off.':'حفاظت بند ہے۔','Protection on.':'حفاظت آن ہے۔','Protection is waiting for speed.':'حفاظت رفتار کا انتظار کر رہی ہے۔','Protection has no motion readings.':'فون کی حرکت پتہ نہیں چل رہی۔',
 'Protection is starting.':'حفاظت شروع ہو رہی ہے۔','Protection paused.':'حفاظت رکی ہوئی ہے۔','No server set.':'سرور سیٹ نہیں ہے۔','Connecting.':'کنیکٹ ہو رہا ہے۔','Offline.':'انٹرنیٹ نہیں ہے۔',
 'Control room reachable.':'کنٹرول روم سے رابطہ ہے۔','Control room is off.':'کنٹرول روم بند ہے۔','Location off.':'لوکیشن بند ہے۔','No GPS signal.':'لوکیشن نہیں مل رہی۔','Location not saved.':'لوکیشن محفوظ نہیں ہوئی۔',
 'Are you OK?':'آپ ٹھیک ہیں؟',"I'm OK":'میں ٹھیک ہوں','Send help now':'ابھی مدد بھیجیں','The server will ask for help at zero.':'زیرو پر سرور خود مدد مانگ لے گا۔',
 'Not sent yet. Trying to connect.':'ابھی نہیں بھیجا گیا۔ کنیکٹ ہو رہا ہے۔','Offline. The server is still counting down.':'انٹرنیٹ نہیں ہے۔ سرور پر گنتی چل رہی ہے۔',
 // Emergency
 'An ambulance is coming':'ایمبولینس نکل چکی ہے','The crew has arrived':'ایمبولینس پہنچ گئی ہے','Going to hospital':'ہسپتال جا رہے ہیں','Help is asked for':'مدد مانگ لی گئی ہے',
 'Sending your answer':'آپ کا جواب بھیج رہے ہیں','Asking for help':'مدد مانگ رہے ہیں','Not sent yet':'ابھی نہیں بھیجا گیا','Your answer is not sent yet':'آپ کا جواب ابھی نہیں گیا',
 'About {n} min · {km} km':'تقریباً {n} منٹ · {km} کلومیٹر','Report {code}':'رپورٹ {code}',
 'Control room saw this':'کنٹرول روم نے دیکھ لیا ہے','Ambulance crew saw this':'ایمبولینس والوں نے دیکھ لیا ہے',
 'Sent':'بھیج دیا','Seen':'دیکھ لیا','Hospital':'ہسپتال','done':'ہو گیا','waiting':'انتظار',
 'Stop sound':'آواز بند کریں','Call 1122':'1122 کو کال','More':'مزید','Back':'واپس',"I'm safe":'میں محفوظ ہوں','The person is safe':'وہ محفوظ ہیں',
 'This asks control to call. It does not stop help.':'کنٹرول روم آپ کو کال کرے گا۔ مدد نہیں رکے گی۔',
 'Reported safe. Control must call to confirm and close the report.':'بتا دیا کہ سب ٹھیک ہے۔ کنٹرول روم کال کر کے رپورٹ بند کرے گا۔',
 'Help was already asked for before your answer arrived.':'آپ کے جواب سے پہلے مدد مانگی جا چکی تھی۔','Tap the green button. Control will call you and close it.':'ہرا بٹن دبائیں۔ کنٹرول روم کال کر کے اسے بند کرے گا۔',
 'No control room is watching right now. Call for help yourself too.':'ابھی کنٹرول روم میں کوئی نہیں دیکھ رہا۔ خود بھی کال کریں۔','Offline. Showing the last confirmed update.':'انٹرنیٹ نہیں ہے۔ یہ آخری خبر ہے۔',
 'Turn sound back on':'آواز دوبارہ کھولیں','Turn sound on':'آواز کھولیں','The crew can make this phone ring. Is it safe?':'عملہ یہ فون بجا سکے گا۔ کیا یہ محفوظ ہے؟',
 'Phone is staying silent.':'فون خاموش رہے گا۔','Waiting to send your answer.':'آپ کا جواب انٹرنیٹ آتے ہی جائے گا۔','That answer did not go through. Tell control when they call.':'یہ جواب نہیں پہنچا۔ کال آئے تو کنٹرول روم کو بتا دیں۔',
 'Stay safe. Do not move the person unless they are in danger.':'خود محفوظ رہیں۔ خطرہ نہ ہو تو انہیں نہ ہلائیں۔',"I'm going there":'میں جا رہا/رہی ہوں','Control knows you are going.':'کنٹرول روم کو پتہ ہے کہ آپ جا رہے ہیں۔',
 'Find them':'انہیں ڈھونڈیں','Open directions':'راستہ دیکھیں','Cannot open directions.':'راستہ نہیں کھل رہا۔','Not confirmed':'تصدیق نہیں ہوئی',
 'Location unknown. Lahore centre shown to control.':'لوکیشن نہیں ملی۔ کنٹرول روم کو لاہور کا سینٹر نظر آ رہا ہے۔','Reported at {time}':'{time} کی لوکیشن','Where':'جگہ',
 'Confirmed by {name}':'{name} نے تصدیق کی','No hospital confirmed yet':'ابھی ہسپتال طے نہیں ہوا','Updates':'اب تک کیا ہوا','Emergency closed':'ایمرجنسی ختم','Check cancelled':'آپ محفوظ ہیں','Done':'ٹھیک ہے',
 'Received by the Zimma server. Waiting for confirmation. The server may send help until it receives your answer.':'سرور کو مل گیا ہے۔ جب تک آپ کا جواب نہیں پہنچتا، سرور مدد بھیج سکتا ہے۔','Check again':'دوبارہ دیکھیں',
 'The server no longer has this report.':'سرور کے پاس اب یہ رپورٹ نہیں ہے','Its data may have been reset. No one is working on it now.':'شاید سرور کا ڈیٹا مٹ گیا۔ ابھی اس پر کوئی کام نہیں کر رہا۔','Send again':'دوبارہ بھیجیں','Clear it from this phone':'اس فون سے ہٹا دیں',
 'Sending now.':'بھیج رہے ہیں۔','Waiting for the server.':'سرور کا انتظار ہے۔','Keep this screen open. We will retry.':'یہ اسکرین کھلی رکھیں۔ ہم کوشش کرتے رہیں گے۔','Cannot reach the server.':'سرور سے رابطہ نہیں ہو رہا۔','Set the server address in Settings.':'سیٹنگز میں سرور کا ایڈریس ڈالیں۔',
 'Send by SMS':'SMS سے بھیجیں','Tap Send in Messages. The app will keep retrying.':'میسجز میں Send دبائیں۔ ایپ بھی کوشش کرتی رہے گی۔','No SMS number saved from the server.':'SMS کا نمبر محفوظ نہیں ہے۔','Retry now':'ابھی کوشش کریں',
 'Connection settings':'کنکشن سیٹنگز','Cancel this request':'یہ ریکویسٹ کینسل کریں','Cancel this request?':'یہ ریکویسٹ کینسل کریں؟','Keep trying':'کوشش جاری رکھیں','It has not been sent.':'یہ ابھی نہیں بھیجی گئی۔',
 'It may already have reached the server. Zimma will check, and tell you if help was asked for.':'شاید یہ سرور تک پہنچ چکی ہو۔ ہم دیکھ کر بتائیں گے کہ مدد مانگی گئی یا نہیں۔',
 // Questions, cards, ring
 'Awake?':'ہوش میں ہیں؟','Breathing normally?':'سانس ٹھیک آ رہی ہے؟','Heavy bleeding?':'بہت خون نکل رہا ہے؟','Yes':'ہاں','No':'نہیں','Not sure':'پتہ نہیں','Skip these questions':'یہ سوال چھوڑ دیں','Condition':'حالت',
 'This helps the crew get ready. Help is already asked for.':'اس سے ایمبولینس والے تیاری کر لیں گے۔ مدد مانگی جا چکی ہے۔','The emergency team asks':'ایمرجنسی ٹیم پوچھ رہی ہے',
 'Is it safe to talk?':'بات کرنا محفوظ ہے؟','Can you see the ambulance?':'ایمبولینس نظر آ رہی ہے؟','Is someone with you?':'کوئی آپ کے ساتھ ہے؟','Are you inside a building?':'آپ کسی بلڈنگ کے اندر ہیں؟','Can someone meet the ambulance at the road?':'کوئی سڑک پر جا کر ایمبولینس کو مل سکتا ہے؟',
 'If you tap No, this phone goes silent and stays silent.':'“نہیں” دبانے سے فون خاموش ہو جائے گا اور خاموش ہی رہے گا۔',
 'Ambulance is looking for you':'ایمبولینس آپ کو ڈھونڈ رہی ہے','Your phone is ringing so they can find you.':'فون اس لیے بج رہا ہے کہ وہ آپ تک پہنچ سکیں۔','Stop':'بند کریں','Stay silent':'خاموش رہیں','Not safe to make noise? Tap Stay silent. The crew will be told.':'آواز سے خطرہ ہے؟ “خاموش رہیں” دبائیں۔ ایمبولینس والوں کو پتہ چل جائے گا۔',
 // Place and home
 'Describe the place':'جگہ کی نشانی بتائیں','Landmark':'نشانی','Blue gate beside the pharmacy':'میڈیکل اسٹور کے ساتھ نیلا گیٹ','Floor':'منزل','2nd floor':'دوسری منزل','Use my home':'میرا گھر','Send':'بھیجیں',
 'Keep it under 120 letters.':'120 حروف سے کم رکھیں۔','The crew can see this.':'ایمبولینس والے یہ دیکھ سکتے ہیں۔','Waiting to send.':'انٹرنیٹ آتے ہی جائے گا۔','This server did not take it. Tell control when they call.':'یہ نہیں پہنچا۔ کال آئے تو کنٹرول روم کو بتا دیں۔',
 'My home':'میرا گھر','Saved only on this phone. In an emergency you choose when to send it.':'یہ صرف اس فون میں رہتا ہے۔ ایمرجنسی میں بھیجنا آپ کی مرضی ہے۔','Save':'محفوظ کریں','Saved.':'محفوظ ہو گیا۔',
 // Evidence
 'Photos and voice':'تصاویر اور آواز','Photo':'تصویر','Back photo':'پیچھے کی تصویر','Front photo':'سامنے کی تصویر','Voice note':'وائس نوٹ','Take photo':'تصویر لیں','Skip':'چھوڑ دیں',
 'Sharing in {n} s':'{n} سیکنڈ میں بھیجیں گے','Recording · {n} s':'ریکارڈنگ · {n} سیکنڈ','Record 10 s':'10 سیکنڈ ریکارڈ کریں','{name} unavailable. Try again.':'{name} نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
 'Received':'پہنچ گیا','Upload interrupted.':'بھیجنا رک گیا۔','Too large. Take another photo.':'تصویر بہت بڑی ہے۔ دوسری لیں۔','Upload failed.':'نہیں بھیجا جا سکا۔','Cannot upload. Check connection.':'نہیں جا رہا۔ انٹرنیٹ دیکھیں۔','Retry':'دوبارہ',
 'Check camera and microphone access.':'کیمرہ اور مائیک کی اجازت دیکھیں۔','Allow access in phone settings.':'فون کی سیٹنگز میں اجازت دیں۔','Unavailable on this phone.':'یہ اس فون پر نہیں چلتا۔','Stopped because the phone was ringing.':'فون بجنے کی وجہ سے رک گیا۔','Close':'بند کریں','Play':'چلائیں','Pause':'روکیں','Open':'کھولیں',
 // Family
 'Call my hospital':'میرے ہسپتال کو کال','No hospital number on your medical card.':'میڈیکل کارڈ پر ہسپتال کا نمبر نہیں ہے۔','Share live status with family':'گھر والوں کو لائیو لنک بھیجیں','Link not shared':'لنک نہیں بھیجا گیا',
 'No medical details. In this demo it opens only on the same network.':'میڈیکل معلومات نہیں جاتیں۔ ڈیمو میں صرف اسی نیٹ ورک پر کھلے گا۔',
 'Text my family':'گھر والوں کو میسج','No family contacts on your medical card.':'میڈیکل کارڈ پر گھر والوں کا نمبر نہیں ہے۔',
 'Demo: no call was made':'ڈیمو: کوئی کال نہیں کی گئی','Cannot open the phone app.':'فون ایپ نہیں کھل رہی۔','No text was sent':'میسج نہیں بھیجا گیا','Check the numbers. Emergency numbers are blocked.':'نمبر دیکھیں۔ ایمرجنسی نمبر بند ہیں۔','This phone cannot send texts.':'یہ فون میسج نہیں بھیج سکتا۔','Cannot open Messages.':'میسجز نہیں کھل رہے۔',
 'Ambulance assigned':'ایمبولینس نکل چکی ہے','Crew arrived':'ایمبولینس پہنچ گئی','On the way to hospital':'ہسپتال جا رہے ہیں',
 // Map and Find them
 'Map unavailable. Use the coordinates.':'نقشہ نہیں کھل رہا۔ نیچے لوکیشن دیکھیں۔','Help here':'مدد یہاں چاہیے','Ambulance':'ایمبولینس','Straight line, not the road.':'سیدھا فاصلہ، سڑک کا نہیں۔','{n} m':'{n} میٹر','{n} km':'{n} کلومیٹر',
 'Turn left':'بائیں مڑیں','Turn right':'دائیں مڑیں','Turn around':'پیچھے مڑیں','Straight ahead':'سیدھا آگے','You are close. Look around.':'آپ قریب ہیں۔ آس پاس دیکھیں۔','Compass weak. Wave the phone in an 8':'کمپاس کمزور ہے۔ فون کو 8 کی شکل میں گھمائیں',
 'Your location is needed to show the way.':'راستہ دکھانے کے لیے آپ کی لوکیشن چاہیے۔','This phone has no compass. Go {way}.':'اس فون میں کمپاس نہیں ہے۔ {way} کی طرف جائیں۔','Direction is estimated from your walk.':'سمت آپ کے چلنے سے اندازاً لی گئی ہے۔','Walk a few steps to see the direction.':'سمت دیکھنے کے لیے چند قدم چلیں۔','Watch the road, not the screen.':'اسکرین نہیں، سڑک دیکھیں۔','Use camera':'کیمرہ کھولیں','Hide camera':'کیمرہ بند کریں',
 'north':'شمال','north-east':'شمال مشرق','east':'مشرق','south-east':'جنوب مشرق','south':'جنوب','south-west':'جنوب مغرب','west':'مغرب','north-west':'شمال مغرب',
 // Help someone else
 'What happened?':'کیا ہوا؟','Say what you see, and a landmark.':'جو نظر آ رہا ہے وہ لکھیں، اور کوئی نشانی۔','How many people?':'کتنے لوگ؟','Fewer':'کم','More people':'زیادہ','Your location':'آپ کی لوکیشن','Pinned place':'چنی ہوئی جگہ','Correct to about {n} m':'تقریباً {n} میٹر تک درست','Place names and map data: OpenStreetMap contributors':'جگہوں کے نام: OpenStreetMap contributors','No location yet':'ابھی لوکیشن نہیں ملی','Use my location':'میری لوکیشن لیں','Location unavailable.':'لوکیشن نہیں مل رہی۔',
 'Pin another place':'کوئی اور جگہ چنیں','Tap the map to place the pin.':'نقشے پر جگہ دبائیں۔','Latitude':'Latitude','Longitude':'Longitude','Choose a pin or enter valid coordinates.':'نقشے پر جگہ چنیں یا صحیح نمبر لکھیں۔','Send for help':'مدد بلائیں','Add photos and a voice note after sending.':'تصاویر اور وائس نوٹ بھیجنے کے بعد۔',
 // Medical card
 'Allergies':'الرجی','Demo card, not an official document':'ڈیمو کارڈ، سرکاری نہیں','About me':'میرے بارے میں','Health':'صحت','Family contacts':'گھر والوں کے نمبر','My hospital':'میرا ہسپتال',
 'Name':'نام','Phone':'فون نمبر','Age in years':'عمر','Blood group':'بلڈ گروپ','Not known':'پتہ نہیں','Conditions':'بیماریاں','Medicines':'دوائیاں','Other notes':'اور کوئی بات','Separate items with a comma.':'ہر چیز کے بعد کوما لگائیں۔','No contacts added.':'کوئی نمبر نہیں ہے۔','Contact name':'نام','Remove':'ہٹائیں','Add contact':'نمبر شامل کریں',
 'Choose a hospital':'ہسپتال چنیں','Hide hospitals':'لسٹ بند کریں','Search Lahore hospitals':'لاہور کے ہسپتال ڈھونڈیں','OpenStreetMap contributors · Distance from your last location':'OpenStreetMap contributors · آپ کی آخری لوکیشن سے فاصلہ','OpenStreetMap contributors · Distance from Lahore centre':'OpenStreetMap contributors · لاہور کے سینٹر سے فاصلہ',
 'List unavailable. Type a name and phone below.':'لسٹ نہیں کھل رہی۔ نیچے نام اور نمبر لکھیں۔','Loading hospitals…':'لسٹ آ رہی ہے…','No matching hospitals.':'کوئی ہسپتال نہیں ملا۔','Hospital name':'ہسپتال کا نام','Hospital phone (enter yourself)':'ہسپتال کا نمبر (خود لکھیں)',
 'Share during an emergency':'ایمرجنسی میں شیئر کریں','Share the card with control, the assigned crew and the accepting hospital. The server may text your contacts. Changes apply there after sync.':'کارڈ کنٹرول روم، ایمبولینس اور ہسپتال کو نظر آئے گا۔ سرور آپ کے گھر والوں کو میسج بھیج سکتا ہے۔ تبدیلی انٹرنیٹ پر جانے کے بعد لاگو ہوگی۔',
 'Use sample details. Your card is saved securely on this phone and synced with your server.':'فرضی معلومات لکھیں۔ کارڈ اس فون میں محفوظ رہتا ہے اور آپ کے سرور پر جاتا ہے۔','Skip for now':'ابھی چھوڑ دیں','Waiting to sync. Check your connection and details.':'ابھی سرور پر نہیں گیا۔ انٹرنیٹ اور معلومات دیکھیں۔','Card synced.':'کارڈ سرور پر چلا گیا۔','Last updated {time}':'آخری تبدیلی {time}',
 'Check the age.':'عمر ٹھیک کریں۔','Use up to 10 contacts and 50 entries per medical list.':'زیادہ سے زیادہ 10 نمبر اور ہر لسٹ میں 50 چیزیں۔','Add each contact’s name and a valid non-emergency phone number.':'ہر نمبر کے ساتھ نام اور صحیح فون نمبر لکھیں۔ ایمرجنسی نمبر نہیں چلتے۔','Check the hospital phone number. Emergency numbers are blocked.':'ہسپتال کا نمبر دیکھیں۔ ایمرجنسی نمبر بند ہیں۔',
 'Leave without saving?':'محفوظ کیے بغیر جائیں؟','Keep editing':'لکھتے رہیں','Leave':'جائیں',
 // First run and permissions
 'Choose your language':'اپنی زبان چنیں','Step {n} of {all}':'{all} میں سے {n}','Demo only. Use sample details.':'یہ صرف ڈیمو ہے۔ فرضی معلومات لکھیں۔','Allow access':'اجازت دیں','Access off':'اجازت نہیں ملی','You can allow access later in phone settings.':'آپ بعد میں فون کی سیٹنگز سے اجازت دے سکتے ہیں۔','Unavailable':'نہیں چل رہا','You can continue without this feature.':'آپ اس کے بغیر بھی چل سکتے ہیں۔',
 'Share your location':'اپنی لوکیشن دیں','Show responders where to go. Your last location stays on this phone until you request help.':'تاکہ مدد والے آپ تک پہنچ سکیں۔ جب تک آپ مدد نہ مانگیں، لوکیشن اسی فون میں رہتی ہے۔',
 'Get updates':'خبر ملتی رہے','See local updates if the ambulance status changes while the app is running. There are no remote alerts.':'ایپ چل رہی ہو تو ایمبولینس کی خبر ملے گی۔ ایپ بند ہو تو کوئی اطلاع نہیں آتی۔',
 'Share photos':'تصاویر بھیجیں','After you send for help, Zimma can take a front and back photo while open. You can skip before capture.':'مدد مانگنے کے بعد ایپ آگے اور پیچھے کی تصویر لے سکتی ہے۔ آپ پہلے ہی روک سکتے ہیں۔',
 'Share a voice note':'وائس نوٹ بھیجیں','After sending help, record ten seconds of sound while the app is open. Tap Skip to stop.':'مدد مانگنے کے بعد دس سیکنڈ کی آواز ریکارڈ ہوگی۔ روکنے کے لیے “چھوڑ دیں” دبائیں۔',
 // Settings, protection, history
 'Language':'زبان','Server':'سرور','Server address':'سرور کا ایڈریس','Use a trusted server. It receives your reports and saved card.':'صرف بھروسے والا سرور ڈالیں۔ آپ کی رپورٹ اور کارڈ اسی پر جاتے ہیں۔','Test connection':'کنکشن چیک کریں','Save and connect':'محفوظ کر کے کنیکٹ کریں','Checking…':'چیک ہو رہا ہے…',
 'Connected to the server.':'سرور سے کنیکٹ ہو گیا۔','Address saved.':'ایڈریس محفوظ ہو گیا۔','Enter the server address, including http:// or https://':'سرور کا پورا ایڈریس لکھیں، http:// یا https:// کے ساتھ','Check the server address.':'سرور کا ایڈریس دیکھیں۔',
 'Permissions':'اجازتیں','While the app is closed':'جب ایپ بند ہو','Motion checks stop. A check already received by the server still counts down. Unsent alerts retry when you reopen Zimma.':'حرکت کی جانچ رک جاتی ہے۔ جو گنتی سرور پر شروع ہو چکی وہ چلتی رہتی ہے۔ جو نہیں گیا وہ ایپ دوبارہ کھولنے پر جائے گا۔',
 'Allow location all the time to save your last position. Android shows a service notification while tracking.':'آخری لوکیشن محفوظ رکھنے کے لیے ہر وقت کی اجازت دیں۔ Android ایک نوٹیفکیشن دکھاتا رہے گا۔','Background location':'ایپ بند ہو تب بھی لوکیشن','Background location needs a separate Android build. It is off in Expo Go and on iPhone.':'اس کے لیے الگ Android ایپ چاہیے۔ Expo Go اور iPhone پر یہ بند ہے۔',
 'Location service':'لوکیشن سروس','Choose “Allow all the time” in phone settings.':'فون کی سیٹنگز میں “Allow all the time” چنیں۔','Off. Check phone settings.':'بند ہے۔ فون کی سیٹنگز دیکھیں۔','Open phone settings':'فون کی سیٹنگز کھولیں','Cannot open settings.':'سیٹنگز نہیں کھل رہیں۔',
 'Delete my data on this phone':'اس فون سے میرا ڈیٹا مٹائیں','Delete saved data?':'محفوظ ڈیٹا مٹا دیں؟','This removes your card, device identity, location and settings. Server records stay on the server.':'کارڈ، فون کی پہچان، لوکیشن اور سیٹنگز مٹ جائیں گی۔ سرور کا ریکارڈ سرور پر رہے گا۔','Keep':'رہنے دیں','Delete':'مٹا دیں',
 'Protection':'حفاظت','Drop test':'گرانے کا ٹیسٹ','Vehicle':'گاڑی','Fall and crash watch':'گرنے اور ٹکر پر نظر',
 'TEST · Below 0.4 g for 100 ms, then above 2.5 g within 0.5 s. You have 10 seconds to answer.':'ٹیسٹ · 0.4 g سے کم 100 ms، پھر آدھے سیکنڈ میں 2.5 g سے زیادہ۔ جواب کے لیے 10 سیکنڈ ہیں۔','Above 25 km/h, then a hit above 4 g, then below 5 km/h within 10 seconds. You have 30 seconds to answer.':'رفتار 25 سے اوپر، پھر 4 g سے زیادہ جھٹکا، پھر 10 سیکنڈ میں رفتار 5 سے کم۔ جواب کے لیے 30 سیکنڈ ہیں۔',
 'Waiting for motion…':'حرکت کا انتظار ہے…','Turn protection on to see live readings.':'لائیو ریڈنگ دیکھنے کے لیے حفاظت آن کریں۔','Solid line: g. Dashed line: spin.':'سیدھی لائن: g۔ ٹوٹی لائن: گھماؤ۔','Motion':'حرکت','Spin':'گھماؤ','Last free fall':'آخری بار گرنا','Peak':'سب سے تیز','Speed':'رفتار',
 'Keep the app open. Detection pauses when locked. A throw can look like a fall. Protection comes back by itself 5 seconds after a check ends.':'ایپ کھلی رکھیں۔ فون لاک ہو تو جانچ رک جاتی ہے۔ فون پھینکنا بھی گرنا لگ سکتا ہے۔ چیک ختم ہونے کے 5 سیکنڈ بعد حفاظت خود دوبارہ آن ہو جاتی ہے۔','Motion unavailable':'حرکت پتہ نہیں چل رہی','Check motion access on this phone.':'فون میں حرکت کی اجازت دیکھیں۔',
 'History':'پرانی رپورٹس','Refresh':'تازہ کریں','Loading reports…':'رپورٹس آ رہی ہیں…','Offline. Only reports already loaded are shown.':'انٹرنیٹ نہیں ہے۔ صرف پہلے والی رپورٹس نظر آ رہی ہیں۔','No reports yet.':'ابھی کوئی رپورٹ نہیں۔','TEST':'ٹیسٹ',
 'Fall':'گرنا','Crash':'ٹکر','Hurt':'چوٹ','Ill':'بیماری','Someone else':'کوئی اور','Checking':'جانچ','Open now':'مدد مانگی گئی','On the way':'راستے میں','At the scene':'موقع پر','To hospital':'ہسپتال کی طرف','Closed':'ختم','Cancelled':'کینسل',
 'Cannot read secure storage. Unlock the phone and try again.':'فون کا محفوظ ڈیٹا نہیں کھل رہا۔ فون ان لاک کر کے دوبارہ کوشش کریں۔',
 'Could not delete all data. Please try again.':'سارا ڈیٹا نہیں مٹ سکا۔ دوبارہ کوشش کریں۔',
 // 3-second card and family cards
 'Name not filled':'نام نہیں لکھا','Age {n}':'عمر {n}','None known (person said)':'کوئی نہیں (خود بتایا)','NOT FILLED':'نہیں لکھا گیا','Watch out':'خیال رکھیں','Blood thinner':'خون پتلا کرنے کی دوا','Insulin':'انسولین','Heart device':'دل میں مشین','Pregnant':'حاملہ',
 'Illnesses':'بیماریاں','self-reported':'خود بتایا','from report':'رپورٹ سے','Call family':'گھر والوں کو کال','File number':'فائل نمبر','Notes':'اور بات','Last checked {time}':'آخری بار دیکھا {time}','None known':'کوئی نہیں ہے','Tick only what is true.':'صرف وہی چنیں جو سچ ہو۔',
 // Help for people with disabilities
 'How to help me':'میری مدد کیسے کریں','The crew sees this with your card.':'عملہ یہ آپ کے کارڈ کے ساتھ دیکھتا ہے۔',
 'Blind or low vision':'نظر نہیں آتا یا کم آتا ہے','Say who you are before you touch them.':'ہاتھ لگانے سے پہلے بتائیں کہ آپ کون ہیں۔',
 'Deaf or hard of hearing':'سنائی نہیں دیتا یا کم دیتا ہے','Do not phone. Show text on a screen.':'کال نہ کریں۔ اسکرین پر لکھ کر دکھائیں۔',
 'Cannot speak':'بول نہیں سکتے','Ask yes or no questions.':'ہاں یا نہیں والے سوال پوچھیں۔',
 'Uses a wheelchair':'وہیل چیئر استعمال کرتے ہیں','Bring the wheelchair too.':'وہیل چیئر بھی ساتھ لائیں۔',
 'Gets confused easily':'جلدی گھبرا یا الجھ جاتے ہیں','Use short words. Explain each step.':'آسان لفظ بولیں۔ ہر قدم سمجھائیں۔',
 'Speak updates aloud':'خبریں بول کر بتائیں','Also vibrates when something changes. Stops if you say it is not safe to talk.':'کچھ بدلے تو فون تھرتھراتا بھی ہے۔ اگر آپ کہیں کہ بولنا محفوظ نہیں تو رک جاتا ہے۔',
 'Me':'میں','Add a person':'گھر کا فرد شامل کریں','Relation':'رشتہ','Mother':'امی','Remove this person':'یہ کارڈ ہٹائیں','Remove this card?':'یہ کارڈ ہٹا دیں؟','Write a name first.':'پہلے نام لکھیں۔',
 'Card still syncing. Help goes without it.':'کارڈ ابھی نہیں پہنچا۔ مدد کی درخواست اس کے بغیر جائے گی۔',
 'Who?':'کون؟','Someone I do not know':'کوئی اور','Their medical card goes with the request.':'ان کا میڈیکل کارڈ ساتھ جائے گا۔','No medical card is sent. Yours is never sent for another person.':'کوئی میڈیکل کارڈ نہیں جائے گا۔ آپ کا کارڈ کسی اور کے لیے کبھی نہیں جاتا۔','Card sharing is off, so no card is sent.':'کارڈ شیئر کرنا بند ہے، اس لیے کارڈ نہیں جائے گا۔',
 'Their card could not be sent. Show it to the crew.':'ان کا کارڈ نہیں جا سکا۔ ایمبولینس والوں کو یہیں دکھا دیں۔','Show this to a helper':'مدد کرنے والے کو دکھائیں','Medical card. No signal needed.':'میڈیکل کارڈ۔ انٹرنیٹ کے بغیر بھی کھلتا ہے۔',
 // Fill from a photo
 'Fill from a report':'رپورٹ سے بھریں','Take or choose a photo of a printed English report. It stays on this phone and is not kept.':'چھپی ہوئی انگریزی رپورٹ کی تصویر لیں یا چنیں۔ تصویر اسی فون میں رہتی ہے اور محفوظ نہیں ہوتی۔','Choose photo':'تصویر چنیں','Reading…':'پڑھ رہے ہیں…',
 'Text reading works only in the installed app. Look at the photo and type below.':'خود پڑھنا صرف انسٹال کی ہوئی ایپ میں چلتا ہے۔ تصویر دیکھ کر نیچے لکھیں۔','Nothing clear was found. Look at the photo and type below.':'کچھ صاف نہیں ملا۔ تصویر دیکھ کر نیچے لکھیں۔','We can miss things. Read the photo yourself too.':'ہم سے کچھ رہ سکتا ہے۔ تصویر خود بھی پڑھیں۔',
 'Name on the report: {name}. Is it the right person?':'رپورٹ پر نام: {name}۔ کیا یہ وہی ہیں؟','Date on the report: {date}. Is it still correct?':'رپورٹ کی تاریخ: {date}۔ کیا یہ اب بھی ٹھیک ہے؟','Is this correct?':'کیا یہ ٹھیک ہے؟','Edit':'بدلیں','The report says: {line}':'رپورٹ پر لکھا ہے: {line}','Pick the blood group yourself':'بلڈ گروپ خود چنیں',
 // Round 3 in an emergency
 'Look for':'یہ ایمبولینس دیکھیں','A different ambulance is coming now.':'اب دوسری ایمبولینس آ رہی ہے۔','About {n} min':'تقریباً {n} منٹ','Danger here?':'یہاں کوئی خطرہ؟','Road crash':'گاڑی کی ٹکر','Fire':'آگ','Someone trapped':'کوئی پھنسا ہے','Electric shock':'کرنٹ',
 'Ambulance accepted':'ایمبولینس نے ہاں کی','Ambulance arrived':'ایمبولینس پہنچی','Hospital said yes':'ہسپتال نے ہاں کی','Handed over':'ہسپتال پہنچا دیا','Times in this demo':'اس ڈیمو کے وقت',
 'Other numbers':'دوسرے نمبر','Ambulance 1122':'ایمبولینس 1122','Police 15':'پولیس 15','Fire 16':'فائر 16','Motorway 130':'موٹروے 130'
} as const
export type Key=keyof typeof ur
export type Say=(key:Key,values?:Record<string,string|number>)=>string
export const say=(lang:Lang='en'):Say=>(key,values)=>(lang==='ur'?ur[key]:key).replace(/\{(\w+)\}/g,(all,k)=>String(values?.[k]??all))
// Text from the server or from an error: translated when we know it, shown as it came when we do not.
export const known=(t:Say,text:string)=>text in ur?t(text as Key):text
