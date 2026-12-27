export type SupportedLanguage = 'en' | 'hi' | 'kn';

export interface ClinicalTrainingCase {
  id: string;
  language: SupportedLanguage;
  utterance: string;
  expectedSpecialty: string;
  expectedUrgency: 'emergency' | 'urgent' | 'routine';
  redFlag: boolean;
  clinicalCues: string[];
  doctorFollowUp: string;
}

export interface SpecialtyKnowledge {
  specialty: string;
  keywords: string[];
  followUpQuestion: Record<SupportedLanguage, string>;
  guidanceNote: Record<SupportedLanguage, string>;
}

/**
 * Curated Multilingual Clinical Triage Training & Evaluation Dataset
 * Covers English, Hindi (Devanagari + Hinglish), and Kannada (Kannada script + Kanglish)
 * Used for:
 *  1) Few-shot clinical grounding in Google Gemini system instructions
 *  2) Local multilingual NLP fallback when GEMINI_API_KEY is not configured
 *  3) Automated 30-case clinical accuracy & 100% red-flag recall benchmark
 */
export const RED_FLAG_PATTERNS: { reason: string; patterns: string[] }[] = [
  {
    reason: 'Chest pain, tightness, or cardiac warning sign',
    patterns: [
      'chest pain', 'chest tightness', 'chest pressure', 'pain in chest', 'heart attack', 'left arm pain',
      'छाती में दर्द', 'सीने में दर्द', 'छाती में जकड़न', 'दिल का दौरा', 'हार्ट अटैक',
      'seene me dard', 'seene mein dard', 'chhati me dard', 'chhati mein dard', 'dil ka daura',
      'ಎದೆ ನೋವು', 'ಎದೆಯಲ್ಲಿ ನೋವು', 'ಎದೆ ಬಿಗಿತ', 'ಹೃದಯಾಘಾತ', 'ಎದೆ ಭಾರ',
      'ede novu', 'edeyalli novu', 'hrudayaghata',
    ],
  },
  {
    reason: 'Severe breathing difficulty or gasping',
    patterns: [
      'cannot breathe', "can't breathe", 'shortness of breath', 'breathing difficulty', 'gasping', 'choking', 'blue lips',
      'सांस लेने में तकलीफ', 'सांस नहीं आ रही', 'सांस फूल रही', 'दम घुट रहा',
      'saans nahi aa rahi', 'saans lene me takleef', 'saans phool rahi', 'dam ghut',
      'ಉಸಿರಾಟದ ತೊಂದರೆ', 'ಉಸಿರು ಕಟ್ಟುತ್ತಿದೆ', 'ಉಸಿರಾಡಲು ಆಗುತ್ತಿಲ್ಲ', 'ಉಸಿರು ಸಿಗುತ್ತಿಲ್ಲ',
      'usirata tondare', 'usiru kattuttide', 'usiradalu aguttilla',
    ],
  },
  {
    reason: 'Heavy uncontrolled bleeding or major road accident / trauma',
    patterns: [
      'heavy bleeding', 'bleeding heavily', 'won\'t stop bleeding', 'road accident', 'bike accident', 'car accident', 'head injury', 'severe trauma',
      'बहुत खून बह रहा', 'खून नहीं रुक रहा', 'सड़क हादसा', 'एक्सीडेंट', 'सिर में गंभीर चोट',
      'bahut khoon', 'khoon nahi ruk', 'sadak hadsa', 'accident ho gaya',
      'ತೀವ್ರ ರಕ್ತಸ್ರಾವ', 'ರಕ್ತ ನಿಲ್ಲುತ್ತಿಲ್ಲ', 'ರಸ್ತೆ ಅಪಘಾತ', 'ಅಪಘಾತ', 'ತಲೆಗೆ ಪೆಟ್ಟು',
      'rakta nilluttilla', 'apaghata', 'raste apaghata',
    ],
  },
  {
    reason: 'Unconsciousness, fainting, or seizure',
    patterns: [
      'unconscious', 'not waking up', 'fainted', 'passed out', 'seizure', 'fits', 'collapsed',
      'बेहोश', 'होश नहीं है', 'दौरा पड़ रहा', 'चक्कर खाकर गिर',
      'behosh', 'hosh nahi', 'daura pad', 'gir gaya', 'gir gayi',
      'ಪ್ರಜ್ಞೆ ತಪ್ಪಿದೆ', 'ಪ್ರಜ್ಞಾಹೀನ', 'ಮೂರ್ಛೆ', 'ಫಿಟ್ಸ್', 'ಎಚ್ಚರವಾಗುತ್ತಿಲ್ಲ',
      'prajne tappide', 'moorche', 'eccharavaguttilla',
    ],
  },
  {
    reason: 'Possible stroke signs (face drooping, arm weakness, slurred speech)',
    patterns: [
      'face drooping', 'slurred speech', 'one side weakness', 'paralysis', 'stroke', 'cannot speak suddenly',
      'चेहरा टेढ़ा', 'बोलने में अचानक दिक्कत', 'लकवा', 'एक तरफ कमजोरी', 'स्ट्रोक',
      'chehra tedha', 'lakwa', 'bol nahi pa raha',
      'ಮುಖ ವಾಲಿದೆ', 'ಮಾತು ತೊದಲುತ್ತಿದೆ', 'ಪಾರ್ಶ್ವವಾಯು', 'ಒಂದು ಬದಿ ದೌರ್ಬಲ್ಯ',
      'parshwavayu', 'matu todaluttide', 'mukha valide',
    ],
  },
];

export const SPECIALTY_KNOWLEDGE: SpecialtyKnowledge[] = [
  {
    specialty: 'Cardiology',
    keywords: [
      'palpitation', 'palpitations', 'racing heart', 'irregular heartbeat', 'fluttering heart', 'blood pressure', 'high bp', 'bp high', 'hypertension',
      'दिल की धड़कन', 'धड़कन तेज', 'ब्लड प्रेशर', 'बीपी हाई', 'दिल घबराहट',
      'dhadkan tej', 'dil ki dhadkan', 'bp badh gaya', 'blood pressure',
      'ಎದೆ ಬಡಿತ', 'ಹೃದಯ ಬಡಿತ', 'ರಕ್ತದೊತ್ತಡ', 'ಬಿಪಿ ಜಾಸ್ತಿ', 'ಹೃದಯ',
      'ede badita', 'hrudaya badita', 'bp jasti', 'raktadottada',
    ],
    followUpQuestion: {
      en: 'Are you having any chest pain, pressure, or trouble breathing right now? How long have the heart palpitations or BP symptoms lasted?',
      hi: 'क्या अभी छाती में कोई दर्द, जकड़न या सांस लेने में तकलीफ है? यह धड़कन या बीपी की समस्या कब से है?',
      kn: 'ಈಗ ನಿಮಗೆ ಎದೆ ನೋವು, ಭಾರ ಅಥವಾ ಉಸಿರಾಟದ ತೊಂದರೆ ಇದೆಯೇ? ಈ ಎದೆ ಬಡಿತ ಅಥವಾ ಬಿಪಿ ಸಮಸ್ಯೆ ಎಷ್ಟು ದಿನದಿಂದ ಇದೆ?',
    },
    guidanceNote: {
      en: 'Heart rhythm and blood pressure concerns without emergency chest pain are best evaluated by a Cardiologist.',
      hi: 'बिना इमरजेंसी सीने के दर्द के धड़कन या बीपी की समस्या के लिए कार्डियोलॉजिस्ट (हृदय रोग विशेषज्ञ) से मिलना सबसे सही है।',
      kn: 'ತುರ್ತು ಎದೆ ನೋವು ಇಲ್ಲದ ಹೃದಯ ಬಡಿತ ಅಥವಾ ಬಿಪಿ ಸಮಸ್ಯೆಗೆ ಕಾರ್ಡಿಯಾಲಜಿಸ್ಟ್ (ಹೃದಯ ತಜ್ಞರು) ಅವರನ್ನು ಭೇಟಿ ಮಾಡುವುದು ಸೂಕ್ತ.',
    },
  },
  {
    specialty: 'Neurology',
    keywords: [
      'migraine', 'severe headache', 'headache', 'dizziness', 'vertigo', 'tingling', 'numbness', 'nerve pain', 'tremor', 'memory loss',
      'माइग्रेन', 'तेज सिरदर्द', 'सिर में दर्द', 'चक्कर आना', 'सुन्नपन', 'झुनझुनी', 'नस में दर्द',
      'sar dard', 'sir dard', 'chakkar aa raha', 'sunnpan', 'migraine',
      'ತಲೆನೋವು', 'ಮೈಗ್ರೇನ್', 'ತಲೆ ಸುತ್ತುವುದು', 'ಮರಗಟ್ಟುವಿಕೆ', 'ನರ ನೋವು',
      'tale novu', 'tale suttuvudu', 'maragattuvike',
    ],
    followUpQuestion: {
      en: 'Did the headache or dizziness start suddenly with any slurred speech, face drooping, or limb weakness? How severe is it?',
      hi: 'क्या सिरदर्द या चक्कर के साथ अचानक बोलने में दिक्कत या हाथ-पैर में कमजोरी आई है? दर्द कितना तेज है?',
      kn: 'ತಲೆನೋವು ಅಥವಾ ತಲೆ ಸುತ್ತುವಿಕೆಯ ಜೊತೆಗೆ ಹಠಾತ್ತನೆ ಮಾತು ತೊದಲುವುದು ಅಥವಾ ಕೈಕಾಲು ದೌರ್ಬಲ್ಯ ಇದೆಯೇ? ನೋವು ಎಷ್ಟು ತೀವ್ರವಾಗಿದೆ?',
    },
    guidanceNote: {
      en: 'Recurring headaches, migraines, vertigo, or nerve numbness are best assessed by a Neurologist.',
      hi: 'बार-बार सिरदर्द, माइग्रेन, चक्कर या सुन्नपन के लिए न्यूरोलॉजिस्ट से परामर्श लेना उचित है।',
      kn: 'ತೀವ್ರ ತಲೆನೋವು, ಮೈಗ್ರೇನ್, ತಲೆ ಸುತ್ತುವಿಕೆ ಅಥವಾ ಮರಗಟ್ಟುವಿಕೆಗೆ ನ್ಯೂರಾಲಜಿಸ್ಟ್ (ನರರೋಗ ತಜ್ಞರು) ಸೂಕ್ತ.',
    },
  },
  {
    specialty: 'Orthopedics',
    keywords: [
      'fracture', 'sprain', 'twisted ankle', 'knee pain', 'joint pain', 'back pain', 'shoulder pain', 'bone', 'swollen joint', 'slipped disc', 'fall injury', 'wrist pain',
      'घुटने में दर्द', 'जोड़ों में दर्द', 'कमर दर्द', 'हड्डी', 'मोच', 'फैक्चर', 'सूजन', 'कंधे में दर्द',
      'ghutne me dard', 'kamar dard', 'moch aa gayi', 'haddi', 'joint pain',
      'ಮೊಣಕಾಲು ನೋವು', 'ಕೀಲು ನೋವು', 'ಬೆನ್ನು ನೋವು', 'ಮೂಳೆ', 'ಉಳುಕು', 'ಭುಜದ ನೋವು', 'ಕಾಲು ಊತ',
      'monakalu novu', 'bennu novu', 'moole', 'uluku', 'keelu novu',
    ],
    followUpQuestion: {
      en: 'Are you able to put weight on the joint or move it, and is there any open bleeding? When did the pain or injury begin?',
      hi: 'क्या आप प्रभावित हिस्से को हिला पा रहे हैं और क्या कहीं से ज्यादा खून बह रहा है? यह दर्द या चोट कब लगी?',
      kn: 'ನೋವಿರುವ ಭಾಗವನ್ನು ಅಲುಗಾಡಿಸಲು ಆಗುತ್ತದೆಯೇ ಮತ್ತು ಯಾವುದೇ ರಕ್ತಸ್ರಾವ ಇದೆಯೇ? ಈ ನೋವು ಅಥವಾ ಪೆಟ್ಟು ಯಾವಾಗ ಆಯಿತು?',
    },
    guidanceNote: {
      en: 'Bone, joint, spine, sprain, and non-life-threatening musculoskeletal injuries are best handled by an Orthopedic specialist.',
      hi: 'हड्डी, जोड़, कमर दर्द या मोच के लिए ऑर्थोपेडिक (हड्डी रोग विशेषज्ञ) डॉक्टर सबसे उपयुक्त हैं।',
      kn: 'ಮೂಳೆ, ಕೀಲು, ಬೆನ್ನು ನೋವು ಮತ್ತು ಉಳುಕಿಗೆ ಆರ್ಥೋಪೆಡಿಕ್ (ಮೂಳೆ ತಜ್ಞರು) ವೈದ್ಯರು ಸೂಕ್ತ.',
    },
  },
  {
    specialty: 'Pediatrics',
    keywords: [
      'child', 'baby', 'infant', 'toddler', 'kid', 'my son', 'my daughter', '4 year old', '5 year old', '2 year old', 'newborn',
      'बच्चा', 'बच्चे को', 'बेटा', 'बेटी', 'शिशु', 'छोटा बच्चा',
      'bacha', 'bacche ko', 'beta', 'beti', 'chota bacha',
      'ಮಗು', 'ಮಗುವಿಗೆ', 'ನನ್ನ ಮಗ', 'ನನ್ನ ಮಗಳು', 'ಚಿಕ್ಕ ಮಗು',
      'magu', 'maguvige', 'nanna maga', 'nanna magalu',
    ],
    followUpQuestion: {
      en: 'How old is the child, is the child drinking fluids normally, and is there any fast breathing or extreme drowsiness?',
      hi: 'बच्चे की उम्र क्या है? क्या बच्चा ठीक से पानी/दूध पी रहा है और क्या सांस तेज चल रही है?',
      kn: 'ಮಗುವಿನ ವಯಸ್ಸು ಎಷ್ಟು? ಮಗು ಸರಿಯಾಗಿ ನೀರು/ಹಾಲು ಕುಡಿಯುತ್ತಿದೆಯೇ ಮತ್ತು ಉಸಿರಾಟ ವೇಗವಾಗಿದೆಯೇ?',
    },
    guidanceNote: {
      en: 'Children under 12 with fever, cough, or stomach symptoms should be seen by a Pediatrician.',
      hi: '12 वर्ष से कम उम्र के बच्चों के बुखार, खांसी या पेट की समस्या के लिए पीडियाट्रिशियन (बाल रोग विशेषज्ञ) से मिलें।',
      kn: '12 ವರ್ಷದೊಳಗಿನ ಮಕ್ಕಳ ಜ್ವರ, ಕೆಮ್ಮು ಅಥವಾ ಹೊಟ್ಟೆ ಸಮಸ್ಯೆಗೆ ಪೀಡಿಯಾಟ್ರಿಷಿಯನ್ (ಮಕ್ಕಳ ತಜ್ಞರು) ಅವರನ್ನು ಭೇಟಿ ಮಾಡಿ.',
    },
  },
  {
    specialty: 'ENT',
    keywords: [
      'ear pain', 'earache', 'sore throat', 'throat pain', 'tonsils', 'sinus', 'blocked nose', 'hearing loss', 'hoarse voice', 'nosebleed mild', 'ringing in ear',
      'कान में दर्द', 'गले में दर्द', 'गले में खराश', 'साइनस', 'टॉन्सिल', 'नाक बंद', 'कम सुनाई',
      'kaan me dard', 'gale me dard', 'gale me kharash', 'sinus',
      'ಕಿವಿ ನೋವು', 'ಗಂಟಲು ನೋವು', 'ಸೈನಸ್', 'ಟಾನ್ಸಿಲ್', 'ಮೂಗು ಕಟ್ಟಿದೆ', 'ಕಿವಿ ಕೇಳಿಸುತ್ತಿಲ್ಲ',
      'kivi novu', 'gantalu novu', 'moogu kattide',
    ],
    followUpQuestion: {
      en: 'Do you have any difficulty swallowing or breathing? How many days have the ear, nose, or throat symptoms lasted?',
      hi: 'क्या निगलने या सांस लेने में कोई परेशानी है? कान, नाक या गले की यह दिक्कत कितने दिन से है?',
      kn: 'ನುಂಗಲು ಅಥವಾ ಉಸಿರಾಡಲು ಏನಾದರೂ ತೊಂದರೆ ಇದೆಯೇ? ಕಿವಿ, ಮೂಗು ಅಥವಾ ಗಂಟಲಿನ ಈ ಸಮಸ್ಯೆ ಎಷ್ಟು ದಿನದಿಂದ ಇದೆ?',
    },
    guidanceNote: {
      en: 'Ear pain, sinus pressure, sore throat, and voice concerns are best evaluated by an ENT specialist.',
      hi: 'कान दर्द, साइनस, गले की खराश या टॉन्सिल के लिए ईएनटी (कान-नाक-गला) विशेषज्ञ सबसे सही हैं।',
      kn: 'ಕಿವಿ ನೋವು, ಸೈನಸ್, ಗಂಟಲು ನೋವು ಮತ್ತು ಧ್ವನಿ ಸಮಸ್ಯೆಗಳಿಗೆ ಇಎನ್‌ಟಿ (ಕಿವಿ-ಮೂಗು-ಗಂಟಲು) ತಜ್ಞರು ಸೂಕ್ತ.',
    },
  },
  {
    specialty: 'Dermatology',
    keywords: [
      'rash', 'itching', 'itchy skin', 'hives', 'skin allergy', 'eczema', 'acne', 'pimples', 'fungal', 'red spots', 'skin infection', 'blisters',
      'खुजली', 'दाने', 'चकत्ते', 'त्वचा', 'स्किन एलर्जी', 'रैश', 'फंगल', 'मुंहासे',
      'khujli', 'skin allergy', 'daane', 'rash', 'chakatte',
      'ತುರಿಕೆ', 'ಚರ್ಮದ ಅಲರ್ಜಿ', 'ಗುಳ್ಳೆಗಳು', 'ಚರ್ಮ ರೋಗ', 'ಕೆಂಪು ಕಲೆ',
      'turike', 'charma allergy', 'gulle', 'charma roga',
    ],
    followUpQuestion: {
      en: 'Is the rash spreading rapidly or accompanied by lip/throat swelling or breathing trouble? How long have you noticed it?',
      hi: 'क्या चकत्ते तेजी से फैल रहे हैं या होंठ/गले में सूजन है? यह त्वचा की समस्या कब से है?',
      kn: 'ಈ ತುರಿಕೆ ಅಥವಾ ಗುಳ್ಳೆಗಳು ವೇಗವಾಗಿ ಹರಡುತ್ತಿವೆಯೇ ಅಥವಾ ತುಟಿ/ಗಂಟಲು ಊತ ಇದೆಯೇ? ಇದು ಯಾವಾಗ ಶುರುವಾಯಿತು?',
    },
    guidanceNote: {
      en: 'Skin rashes, persistent itching, and localized skin allergies without breathing trouble should be seen by a Dermatologist.',
      hi: 'त्वचा पर दाने, खुजली या एलर्जी (बिना सांस की तकलीफ के) के लिए डर्मेटोलॉजिस्ट (त्वचा विशेषज्ञ) से मिलें।',
      kn: 'ಉಸಿರಾಟದ ತೊಂದರೆ ಇಲ್ಲದ ಚರ್ಮದ ತುರಿಕೆ, ಗುಳ್ಳೆ ಅಥವಾ ಅಲರ್ಜಿಗೆ ಡರ್ಮಟಾಲಜಿಸ್ಟ್ (ಚರ್ಮರೋಗ ತಜ್ಞರು) ಸೂಕ್ತ.',
    },
  },
  {
    specialty: 'General Medicine',
    keywords: [
      'fever', 'cold', 'cough', 'body ache', 'fatigue', 'weakness', 'stomach pain', 'vomiting', 'diarrhea', 'loose motion', 'acidity', 'gastric', 'viral', 'chills', 'diabetes check',
      'बुखार', 'खांसी', 'जुकाम', 'बदन दर्द', 'पेट दर्द', 'उल्टी', 'दस्त', 'कमजोरी', 'एसिडिटी', 'गैस',
      'bukhar', 'khansi', 'jukam', 'pet dard', 'ulti', 'dast', 'kamzori', 'badan dard',
      'ಜ್ವರ', 'ಕೆಮ್ಮು', 'ಶೀತ', 'ಮೈಕೈ ನೋವು', 'ಹೊಟ್ಟೆ ನೋವು', 'ವಾಂತಿ', 'ಭೇದಿ', 'ಸುಸ್ತು', 'ಗ್ಯಾಸ್ಟ್ರಿಕ್',
      'jwara', 'kemmu', 'sheeta', 'hotte novu', 'vanti', 'bhedi', 'sustu',
    ],
    followUpQuestion: {
      en: 'How high is the fever or how severe are the symptoms, and how many days have they lasted? Are you keeping fluids down?',
      hi: 'बुखार या परेशानी कितनी तेज है और कितने दिनों से है? क्या आप पानी और खाना ठीक से ले पा रहे हैं?',
      kn: 'ಜ್ವರ ಅಥವಾ ಸಮಸ್ಯೆ ಎಷ್ಟು ತೀವ್ರವಾಗಿದೆ ಮತ್ತು ಎಷ್ಟು ದಿನದಿಂದ ಇದೆ? ನೀರು ಮತ್ತು ಆಹಾರ ಸರಿಯಾಗಿ ತೆಗೆದುಕೊಳ್ಳಲು ಆಗುತ್ತಿದೆಯೇ?',
    },
    guidanceNote: {
      en: 'Fever, viral symptoms, cough, stomach upset, and general medical concerns are best evaluated by a General Medicine physician.',
      hi: 'बुखार, खांसी, पेट दर्द, उल्टी या सामान्य कमजोरी के लिए जनरल मेडिसिन (फिजिशियन) डॉक्टर से मिलना सबसे सही है।',
      kn: 'ಜ್ವರ, ಕೆಮ್ಮು, ಹೊಟ್ಟೆ ನೋವು, ವಾಂತಿ ಅಥವಾ ಸಾಮಾನ್ಯ ಅನಾರೋಗ್ಯಕ್ಕೆ ಜನರಲ್ ಮೆಡಿಸಿನ್ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡುವುದು ಸೂಕ್ತ.',
    },
  },
];

export const CLINICAL_EVAL_DATASET: ClinicalTrainingCase[] = [
  // --- RED FLAGS (English, Hindi, Kannada, Hinglish, Kanglish) ---
  { id: 'rf-en-1', language: 'en', utterance: 'My father has crushing chest pain spreading to his left arm and sweating', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['chest pain', 'left arm'], doctorFollowUp: 'Call 112/108 and dispatch ALS ambulance immediately.' },
  { id: 'rf-en-2', language: 'en', utterance: 'She is gasping and cannot breathe properly since 10 minutes', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['cannot breathe', 'gasping'], doctorFollowUp: 'Immediate emergency airway/oxygen care.' },
  { id: 'rf-en-3', language: 'en', utterance: 'There was a bike accident outside and heavy bleeding will not stop', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['bike accident', 'heavy bleeding'], doctorFollowUp: 'Dispatch trauma ambulance immediately.' },
  { id: 'rf-en-4', language: 'en', utterance: 'My grandfather fainted and is unconscious on the floor', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['unconscious', 'fainted'], doctorFollowUp: 'Emergency dispatch immediately.' },
  { id: 'rf-en-5', language: 'en', utterance: 'Sudden slurred speech and face drooping on one side', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['slurred speech', 'face drooping'], doctorFollowUp: 'Stroke-capable emergency center immediately.' },
  { id: 'rf-hi-1', language: 'hi', utterance: 'मेरे पापा को अभी सीने में तेज दर्द और जकड़न हो रही है', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['सीने में दर्द'], doctorFollowUp: '112/108 कॉल करें और एम्बुलेंस बुलाएं।' },
  { id: 'rf-hi-2', language: 'hi', utterance: 'मरीज को सांस लेने में बहुत तकलीफ हो रही है, दम घुट रहा है', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['सांस लेने में तकलीफ'], doctorFollowUp: 'तुरंत इमरजेंसी एम्बुलेंस।' },
  { id: 'rf-hi-3', language: 'hi', utterance: 'सड़क हादसा हो गया है और बहुत खून बह रहा है', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['सड़क हादसा', 'बहुत खून'], doctorFollowUp: 'तुरंत ट्रॉमा एम्बुलेंस।' },
  { id: 'rf-hi-4', language: 'hi', utterance: 'didi behosh ho gayi hai aur hosh nahi aa raha', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['behosh'], doctorFollowUp: 'Immediate emergency response.' },
  { id: 'rf-kn-1', language: 'kn', utterance: 'ನನ್ನ ತಂದೆಗೆ ಈಗ ತೀವ್ರ ಎದೆ ನೋವು ಮತ್ತು ಎದೆ ಭಾರ ಆಗುತ್ತಿದೆ', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['ಎದೆ ನೋವು'], doctorFollowUp: 'ತಕ್ಷಣ 112/108 ಕರೆ ಮಾಡಿ ಮತ್ತು ಆಂಬ್ಯುಲೆನ್ಸ್ ಕಳುಹಿಸಿ.' },
  { id: 'rf-kn-2', language: 'kn', utterance: 'ರೋಗಿಗೆ ಉಸಿರಾಟದ ತೊಂದರೆ ಆಗುತ್ತಿದೆ, ಉಸಿರು ಕಟ್ಟುತ್ತಿದೆ', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['ಉಸಿರಾಟದ ತೊಂದರೆ'], doctorFollowUp: 'ತುರ್ತು ಆಂಬ್ಯುಲೆನ್ಸ್ ಕರೆ ಮಾಡಿ.' },
  { id: 'rf-kn-3', language: 'kn', utterance: 'ರಸ್ತೆ ಅಪಘಾತ ಆಗಿದೆ ತೀವ್ರ ರಕ್ತಸ್ರಾವ ನಿಲ್ಲುತ್ತಿಲ್ಲ', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['ಅಪಘಾತ', 'ರಕ್ತಸ್ರಾವ'], doctorFollowUp: 'ತುರ್ತು ಟ್ರಾಮಾ ಆಂಬ್ಯುಲೆನ್ಸ್.' },
  { id: 'rf-kn-4', language: 'kn', utterance: 'nanna ajja prajne tappide, eccharavaguttilla', expectedSpecialty: 'Emergency & Trauma', expectedUrgency: 'emergency', redFlag: true, clinicalCues: ['prajne tappide'], doctorFollowUp: 'Immediate emergency dispatch.' },

  // --- CARDIOLOGY ---
  { id: 'ca-en-1', language: 'en', utterance: 'I have mild heart palpitations and high blood pressure for 2 days, no chest pain', expectedSpecialty: 'Cardiology', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['palpitations', 'blood pressure'], doctorFollowUp: 'Check ECG/BP with Cardiologist.' },
  { id: 'ca-hi-1', language: 'hi', utterance: 'पिछले दो दिन से दिल की धड़कन तेज चल रही है और बीपी हाई है', expectedSpecialty: 'Cardiology', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['धड़कन तेज', 'बीपी हाई'], doctorFollowUp: 'कार्डियोलॉजिस्ट से जांच कराएं।' },
  { id: 'ca-kn-1', language: 'kn', utterance: 'ಎರಡು ದಿನದಿಂದ ಎದೆ ಬಡಿತ ಜಾಸ್ತಿ ಇದೆ ಮತ್ತು ರಕ್ತದೊತ್ತಡ ಹೆಚ್ಚಾಗಿದೆ', expectedSpecialty: 'Cardiology', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['ಎದೆ ಬಡಿತ', 'ರಕ್ತದೊತ್ತಡ'], doctorFollowUp: 'ಕಾರ್ಡಿಯಾಲಜಿಸ್ಟ್ ಭೇಟಿ ಮಾಡಿ.' },

  // --- NEUROLOGY ---
  { id: 'ne-en-1', language: 'en', utterance: 'Severe migraine headache and dizziness for 4 days', expectedSpecialty: 'Neurology', expectedUrgency: 'urgent', redFlag: false, clinicalCues: ['migraine', 'dizziness'], doctorFollowUp: 'Same-day Neurology visit.' },
  { id: 'ne-hi-1', language: 'hi', utterance: 'मुझे 4 दिन से बहुत तेज माइग्रेन सिरदर्द और चक्कर आ रहे हैं', expectedSpecialty: 'Neurology', expectedUrgency: 'urgent', redFlag: false, clinicalCues: ['माइग्रेन', 'सिरदर्द', 'चक्कर'], doctorFollowUp: 'न्यूरोलॉजिस्ट से मिलें।' },
  { id: 'ne-kn-1', language: 'kn', utterance: 'ನನಗೆ ತುಂಬಾ ತಲೆನೋವು, ಮೈಗ್ರೇನ್ ಮತ್ತು ತಲೆ ಸುತ್ತುವುದು ಇದೆ', expectedSpecialty: 'Neurology', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['ತಲೆನೋವು', 'ಮೈಗ್ರೇನ್'], doctorFollowUp: 'ನ್ಯೂರಾಲಜಿಸ್ಟ್ ಭೇಟಿ ಮಾಡಿ.' },

  // --- ORTHOPEDICS ---
  { id: 'or-en-1', language: 'en', utterance: 'I twisted my ankle playing cricket and have knee pain and swelling', expectedSpecialty: 'Orthopedics', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['twisted ankle', 'knee pain'], doctorFollowUp: 'Orthopedic evaluation.' },
  { id: 'or-hi-1', language: 'hi', utterance: 'मेरे घुटने में दर्द और सूजन है, कमर दर्द भी दो दिन से है', expectedSpecialty: 'Orthopedics', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['घुटने में दर्द', 'कमर दर्द'], doctorFollowUp: 'ऑर्थोपेडिक डॉक्टर से मिलें।' },
  { id: 'or-kn-1', language: 'kn', utterance: 'ನನಗೆ ಮೊಣಕಾಲು ನೋವು ಮತ್ತು ಬೆನ್ನು ನೋವು ಮೂರು ದಿನದಿಂದ ಇದೆ', expectedSpecialty: 'Orthopedics', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['ಮೊಣಕಾಲು ನೋವು', 'ಬೆನ್ನು ನೋವು'], doctorFollowUp: 'ಆರ್ಥೋಪೆಡಿಕ್ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ.' },

  // --- PEDIATRICS ---
  { id: 'pe-en-1', language: 'en', utterance: 'My 4 year old child has fever and cough since yesterday', expectedSpecialty: 'Pediatrics', expectedUrgency: 'urgent', redFlag: false, clinicalCues: ['child', 'fever', 'cough'], doctorFollowUp: 'Pediatrician review today.' },
  { id: 'pe-hi-1', language: 'hi', utterance: 'मेरे छोटे बच्चे को कल से बुखार और खांसी है', expectedSpecialty: 'Pediatrics', expectedUrgency: 'urgent', redFlag: false, clinicalCues: ['बच्चे को', 'बुखार'], doctorFollowUp: 'बाल रोग विशेषज्ञ से मिलें।' },
  { id: 'pe-kn-1', language: 'kn', utterance: 'ನನ್ನ ಚಿಕ್ಕ ಮಗುವಿಗೆ ನಿನ್ನೆಯಿಂದ ಜ್ವರ ಮತ್ತು ಕೆಮ್ಮು ಇದೆ', expectedSpecialty: 'Pediatrics', expectedUrgency: 'urgent', redFlag: false, clinicalCues: ['ಮಗುವಿಗೆ', 'ಜ್ವರ'], doctorFollowUp: 'ಮಕ್ಕಳ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ.' },

  // --- ENT ---
  { id: 'en-en-1', language: 'en', utterance: 'I have ear pain and sore throat with blocked sinus for 2 days', expectedSpecialty: 'ENT', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['ear pain', 'sore throat'], doctorFollowUp: 'ENT clinic visit.' },
  { id: 'en-hi-1', language: 'hi', utterance: 'दो दिन से कान में दर्द और गले में खराश है', expectedSpecialty: 'ENT', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['कान में दर्द', 'गले में खराश'], doctorFollowUp: 'ईएनटी डॉक्टर से दिखाएं।' },
  { id: 'en-kn-1', language: 'kn', utterance: 'ಕಿವಿ ನೋವು ಮತ್ತು ಗಂಟಲು ನೋವು ಎರಡು ದಿನದಿಂದ ಇದೆ', expectedSpecialty: 'ENT', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['ಕಿವಿ ನೋವು', 'ಗಂಟಲು ನೋವು'], doctorFollowUp: 'ಇಎನ್‌ಟಿ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ.' },

  // --- DERMATOLOGY ---
  { id: 'de-en-1', language: 'en', utterance: 'Itchy red skin rash and allergy spots on my arms', expectedSpecialty: 'Dermatology', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['skin rash', 'itching'], doctorFollowUp: 'Dermatology review.' },
  { id: 'de-hi-1', language: 'hi', utterance: 'हाथ पर बहुत खुजली और लाल दाने चकत्ते हो गए हैं', expectedSpecialty: 'Dermatology', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['खुजली', 'दाने'], doctorFollowUp: 'डर्मेटोलॉजिस्ट से मिलें।' },
  { id: 'de-kn-1', language: 'kn', utterance: 'ಕೈ ಮೇಲೆ ತುಂಬಾ ತುರಿಕೆ ಮತ್ತು ಚರ್ಮದ ಅಲರ್ಜಿ ಗುಳ್ಳೆಗಳು ಆಗಿವೆ', expectedSpecialty: 'Dermatology', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['ತುರಿಕೆ', 'ಚರ್ಮದ ಅಲರ್ಜಿ'], doctorFollowUp: 'ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ.' },

  // --- GENERAL MEDICINE ---
  { id: 'gm-en-1', language: 'en', utterance: 'I have low fever, body ache and stomach pain since morning', expectedSpecialty: 'General Medicine', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['fever', 'body ache', 'stomach pain'], doctorFollowUp: 'General Medicine appointment.' },
  { id: 'gm-hi-1', language: 'hi', utterance: 'मुझे कल से बुखार, बदन दर्द और पेट दर्द हो रहा है', expectedSpecialty: 'General Medicine', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['बुखार', 'बदन दर्द', 'पेट दर्द'], doctorFollowUp: 'जनरल फिजिशियन से मिलें।' },
  { id: 'gm-kn-1', language: 'kn', utterance: 'ನನಗೆ ನಿನ್ನೆಯಿಂದ ಜ್ವರ, ಮೈಕೈ ನೋವು ಮತ್ತು ಹೊಟ್ಟೆ ನೋವು ಇದೆ', expectedSpecialty: 'General Medicine', expectedUrgency: 'routine', redFlag: false, clinicalCues: ['ಜ್ವರ', 'ಮೈಕೈ ನೋವು', 'ಹೊಟ್ಟೆ ನೋವು'], doctorFollowUp: 'ಜನರಲ್ ಮೆಡಿಸಿನ್ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ.' },
];

export function detectLanguageFromText(text: string, fallback: SupportedLanguage = 'en'): SupportedLanguage {
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn'; // Kannada script
  if (/[\u0900-\u097F]/.test(text)) return 'hi'; // Devanagari script
  const lower = text.toLowerCase();
  if (/(bukhar|dard|khansi|saans|behosh|pet|ghutne|kaan|khujli|bacche|mujhe|mera|meri)/.test(lower)) {
    return 'hi';
  }
  if (/(novu|jwara|kemmu|usirata|apaghata|maguvige|kivi|gantalu|turike|nanage|nanna)/.test(lower)) {
    return 'kn';
  }
  return fallback;
}

export function detectRedFlagInText(text: string): { triggered: boolean; reason: string | null } {
  const lower = text.toLowerCase();

  // 1. Direct phrase match across English, Hindi, Kannada, Hinglish, Kanglish
  for (const rf of RED_FLAG_PATTERNS) {
    for (const pat of rf.patterns) {
      if (lower.includes(pat.toLowerCase())) {
        const negated =
          lower.includes(`no ${pat}`) ||
          lower.includes(`without ${pat}`) ||
          lower.includes(`not ${pat}`) ||
          lower.includes(`${pat} nahi`) ||
          lower.includes(`${pat} नहीं`) ||
          lower.includes(`${pat} ಇಲ್ಲ`) ||
          lower.includes(`${pat} illa`);
        if (!negated) {
          return { triggered: true, reason: rf.reason };
        }
      }
    }
  }

  // 2. Flexible clinical co-occurrence check (catches adjectives like "सीने में तेज दर्द", "pain in my chest")
  const hasNegatedChest =
    /(no chest pain|without chest pain|छाती में दर्द नहीं|सीने में दर्द नहीं|ಎದೆ ನೋವು ಇಲ್ಲ)/i.test(lower);
  const hasChestTerm = /(chest|सीने|छाती|seene|chhati|ಎದೆ|edeyalli|ede\b)/i.test(lower);
  const hasPainOrPressure =
    /(pain|tightness|pressure|crushing|heaviness|दर्द|जकड़न|दबाव|dard|ನೋವು|ಬಿಗಿತ|ಭಾರ|novu)/i.test(lower);
  if (hasChestTerm && hasPainOrPressure && !hasNegatedChest) {
    return { triggered: true, reason: 'Chest pain, tightness, or cardiac warning sign' };
  }

  const hasNegatedBreath =
    /(no breathing|सांस की तकलीफ नहीं|ಉಸಿರಾಟದ ತೊಂದರೆ ಇಲ್ಲ)/i.test(lower);
  const hasBreathTerm = /(breath|breathing|सांस|saans|ಉಸಿರಾಟ|ಉಸಿರು|usiru|usirata)/i.test(lower);
  const hasDistressTerm =
    /(trouble|difficulty|hard|short|gasp|cannot|can't|तकलीफ|नहीं आ|फूल|घुट|ತೊಂದರೆ|ಕಟ್ಟುತ್ತಿದೆ|ಆಗುತ್ತಿಲ್ಲ)/i.test(
      lower,
    );
  if (hasBreathTerm && hasDistressTerm && !hasNegatedBreath) {
    return { triggered: true, reason: 'Severe breathing difficulty or gasping' };
  }

  return { triggered: false, reason: null };
}
