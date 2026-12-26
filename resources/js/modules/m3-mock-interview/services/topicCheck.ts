// Rule-based topic check: does the answer talk about what the question asks? It compares themes (a list of
// words per theme), not meaning, so it catches answers about something else entirely, not weak arguments.
// Keep the patterns identical to app/Services/Interview/TopicChecker.php (tests/Unit/TopicCheckerTest.php compares them).

/** on = answers the question, weak = work related but not clearly this question, off = something else, unknown = cannot tell. */
export type TopicMatch = "on" | "weak" | "off" | "unknown"

/** [words in the question, words expected in an answer to it], matched from the start of a word. */
const THEMES: [RegExp, RegExp][] = [
  [/(?<![\p{L}\p{N}])(?:about yourself|diri anda)/u, /(?<![\p{L}\p{N}])(?:my name|nama saya|i'm a|i am a|graduat|student|universit|degree|diploma|pelajar|graduan|siswazah|belajar|stud(y|ied|ying)|experience|pengalaman|kerjaya|career|my skills|intern|latihan industri)/ug],
  [/(?<![\p{L}\p{N}])(?:strength|kekuatan)/u, /(?<![\p{L}\p{N}])(?:strength|strong|good at|best at|improv|working on|weak|kekuatan|mahir|perbaiki|kelemahan|pandai|teratur|organi)/ug],
  [/(?<![\p{L}\p{N}])(?:why (do|did) you want|join our|why product|got you|enjoy|kenapa anda (mahu|memilih)|menarik anda|berminat)/u, /(?<![\p{L}\p{N}])(?:interest|enjoy|passion|attract|career|role|compan|position|minat|seronok|kerjaya|jawatan|syarikat|peranan|suka|love|curious)/ug],
  [/(?<![\p{L}\p{N}])(?:free time|masa lapang)/u, /(?<![\p{L}\p{N}])(?:i (play|run|read|cook|go|join|volunteer|like|love|enjoy|watch|draw|help)|hobb|weekend|every week|suka|main|minat|hujung minggu|setiap)/ug],
  [/(?<![\p{L}\p{N}])(?:deadline|pressure|urgent|very little time|weeks late|tarikh akhir|ketat|segera|lewat)/u, /(?<![\p{L}\p{N}])(?:deadline|due|urgent|on time|in time|priorit|submi|early|late|hours?|days?|weeks?|tarikh akhir|segera|tepat|siap|awal|lewat|jam|hari|minggu|utama)/ug],
  [/(?<![\p{L}\p{N}])(?:environment|manager bring|persekitaran|motivat|motivasi|shift|syif)/u, /(?<![\p{L}\p{N}])(?:environment|manager|supervisor|feedback|support|trust|goal|team|shift|weekend|rest|routine|motivat|energy|persekitaran|pengurus|penyelia|maklum balas|sokong|percaya|syif|cuti|rehat|motivasi|tenaga|rutin)/ug],
  [/(?<![\p{L}\p{N}])(?:three to five|lima tahun)/u, /(?<![\p{L}\p{N}])(?:year|lead|senior|grow|skill|career|goal|mentor|tahun|ketua|berkembang|kemahiran|kerjaya|matlamat|pakar)/ug],
  [/(?<![\p{L}\p{N}])(?:disagree|differently|pushed? back|convince|say no|wanted different|same page|criticis|more senior|don't report|sependapat|berselisih|tidak setuju|yakinkan|berkata tidak|menolak|hala tuju|dikritik|ragu|berbeza daripada pasukan|kuasa)/u, /(?<![\p{L}\p{N}])(?:disagree|agree|discuss|explain|listen|opinion|convinc|suggest|propos|reason|both|respect|evidence|idea|concern|compromis|show(ed)?|prefer|instead|setuju|bincang|terang|dengar|pendapat|yakin|cadang|sebab|bukti|risau|tunjuk|hormat|kompromi|kritik|jelas)/ug],
  [/(?<![\p{L}\p{N}])(?:salary|gaji)/u, /(?<![\p{L}\p{N}])(?:salary|ringgit|rm|range|pay|allowance|package|gaji|julat|elaun|pakej)/ug],
  [/(?<![\p{L}\p{N}])(?:gap in your resume|jurang masa)/u, /(?<![\p{L}\p{N}])(?:gap|took|break|months?|family|year|study|stop|jurang|rehat|bulan|keluarga|tahun|berhenti|ambil)/ug],
  [/(?<![\p{L}\p{N}])(?:two offers|dua tawaran)/u, /(?<![\p{L}\p{N}])(?:offer|learn|salary|pay|grow|mentor|career|compar|choose|tawaran|belajar|gaji|berkembang|kerjaya|banding|pilih)/ug],
  [/(?<![\p{L}\p{N}])(?:more experience|berpengalaman)/u, /(?<![\p{L}\p{N}])(?:learn|experience|skill|deliver|fast|quick|hungry|willing|belajar|pengalaman|kemahiran|cepat|sanggup)/ug],
  [/(?<![\p{L}\p{N}])(?:supervisor or lecturer|bekas penyelia)/u, /(?<![\p{L}\p{N}])(?:supervisor|lecturer|manager|would say|ask for help|too much|perfection|detail|penyelia|pensyarah|pengurus|akan kata|tanya|terlalu|teliti)/ug],
  [/(?<![\p{L}\p{N}])(?:learn|up to date|belajar|terkini|persediaan|getting ready)/u, /(?<![\p{L}\p{N}])(?:learn|course|tutorial|document|practi[cs]e|read|video|youtube|mentor|stud(y|ied)|taught|skill|try|tried|belajar|kursus|dokumentasi|latih|baca|kemahiran|ajar|cuba|faham|understand|realis)/ug],
  [/(?<![\p{L}\p{N}])(?:mistake|wrong|didn't work|badly|didn't go|goes? wrong|kesilapan|salah|tidak menjadi)/u, /(?<![\p{L}\p{N}])(?:mistake|wrong|error|fail|fix|apolog|sorry|correct|missed|forgot|realis|realiz|broke|problem|issue|plan|learn|silap|salah|gagal|betul|maaf|terlupa|sedar|masalah|rosak|rancang|belajar)/ug],
  [/(?<![\p{L}\p{N}])(?:problem|bug|slow feature|broke|incident|challeng|difficult|masalah|pepijat|insiden|mencabar|puncanya)/u, /(?<![\p{L}\p{N}])(?:problem|issue|bug|error|fix|solv|broke|crash|fail|slow|debug|cause|difficult|hard|challeng|struggl|losing|by hand|too long|took (two|three|four|five|a long|hours|days)|automat|reduc|saved|improv|jimat|kurang|stuck|wrong|complain|masalah|isu|pepijat|ralat|baiki|selesai|rosak|gagal|lambat|punca|sukar|susah|cabar|mencabar|aduan|periksa)/ug],
  [/(?<![\p{L}\p{N}])(?:help(ed)? (a|someone|others|you)|struggling|went the extra|asked for help|bantu|membantu|lebih daripada yang diminta)/u, /(?<![\p{L}\p{N}])(?:help|support|explain|teach|taught|assist|guide|ask|show(ed)?|stay|offer|bantu|tolong|terang|ajar|tunjuk|tanya|sokong|temankan)/ug],
  [/(?<![\p{L}\p{N}])(?:goal|matlamat besar)/u, /(?<![\p{L}\p{N}])(?:goal|wanted to|i wanted|timetable|stud(y|ied)|target|achiev|reach|plan|aim|improv|matlamat|sasaran|capai|rancang|jadual)/ug],
  [/(?<![\p{L}\p{N}])(?:worked in a team|organised a group|another team|bekerja dalam pasukan|sekumpulan orang|bekerjasama)/u, /(?<![\p{L}\p{N}])(?:team|group|member|together|role|task|classmate|colleague|pasukan|kumpulan|ahli|bersama|peranan|tugas|rakan|bahagi)/ug],
  [/(?<![\p{L}\p{N}])(?:decision|decide|choose|change direction|prioriti|keputusan|putuskan|tentukan|pilih|ubah rancangan|percaya)/u, /(?<![\p{L}\p{N}])(?:decid|decision|choose|chose|option|risk|priorit|compar|impact|because|trade|first|based on|keputusan|putus|pilih|risiko|utama|banding|kesan|kerana|berdasarkan|dahulu)/ug],
  [/(?<![\p{L}\p{N}])(?:data|analysis|analytics|number|chart|dashboard|report|spreadsheet|metric|sales|findings|curious|indicator|retention|conversion|funnel|analisis|angka|carta|laporan|metrik|jualan|analitik|siri masa|menyiasat|pelik)/u, /(?<![\p{L}\p{N}])(?:data|analy|number|chart|graph|dashboard|report|excel|spreadsheet|metric|sql|sales|percent|trend|figure|rate|survey|track|compar|users?|check|analis|angka|carta|graf|laporan|metrik|jualan|peratus|kadar|semak|pengguna|banding)/ug],
  [/(?<![\p{L}\p{N}])(?:coding|code|programming|language or framework|software engineering|technical|software tool|tool you use|framework|pengaturcaraan|kod|perisian|teknikal|alat)/u, /(?<![\p{L}\p{N}])(?:cod(e|ing)|program|software|app|website|web|system|git|python|java|php|laravel|react|sql|excel|figma|database|api|test|server|framework|tool|bug|deploy|kod|perisian|aplikasi|sistem|laman|alat|atur cara|pangkalan|ujian|komputer|internet)/ug],
  [/(?<![\p{L}\p{N}])(?:test(s|ing)?(?![\p{L}\p{N}])|ujian)/u, /(?<![\p{L}\p{N}])(?:test|check|bug|automat|coverage|user|uji|semak|automatik|pengguna)/ug],
  [/(?<![\p{L}\p{N}])(?:design|ux|user research|portfolio|persona|wireframe|reka bentuk|kajian pengguna|prototaip)/u, /(?<![\p{L}\p{N}])(?:design|redesign|user|screen|layout|prototyp|wireframe|figma|button|colou?r|interview|usab|reka|pengguna|skrin|susun|prototaip|butang|warna|temu bual|kajian)/ug],
  [/(?<![\p{L}\p{N}])(?:customer|complaint|service|support|callers?|case|ticket|pelanggan|aduan|khidmat|servis|kes|tiket|orang awam)/u, /(?<![\p{L}\p{N}])(?:customer|client|guest|user|complain|apolog|sorry|refund|order|call|ticket|service|calm|account|pelanggan|tetamu|aduan|maaf|bayaran|pesanan|panggilan|tiket|servis|khidmat|tenang|akaun|kes|case)/ug],
  [/(?<![\p{L}\p{N}])(?:product|feature|app(?![\p{L}\p{N}])|application|users|stakeholder|release|launch|requirement|backlog|mvp|aplikasi|produk|ciri|pengguna|pelancaran|prd)/u, /(?<![\p{L}\p{N}])(?:product|feature|app|user|customer|launch|release|requirement|stakeholder|feedback|version|market|metric|produk|ciri|aplikasi|pengguna|pelanggan|lancar|versi|maklum balas|pasaran|metrik|pihak)/ug],
  [/(?<![\p{L}\p{N}])(?:check your work|hand it over|after you deliver|how do you know|go on leave|menyemak|serahkan|sambung|dokumentasi)/u, /(?<![\p{L}\p{N}])(?:check|review|test|document|note|feedback|folder|list|confirm|ask|semak|uji|dokumen|nota|maklum balas|senarai|sahkan|tanya)/ug],
  [/(?<![\p{L}\p{N}])(?:missing information|barely know|only have one week|without all the information|messy|incomplete|kurang tahu|tidak lengkap|bersepah|tanpa tahu)/u, /(?<![\p{L}\p{N}])(?:ask|clarif|research|assum|find out|learn|search|clean|missing|check|information|question|tanya|jelas|kaji|andai|cari|belajar|bersih|hilang|semak|maklumat|soalan)/ug],
  [/(?<![\p{L}\p{N}])(?:proud|enjoyed building|banggakan|seronok buat)/u, /(?<![\p{L}\p{N}])(?:project|built|build|system|app|website|proud|creat|develop|projek|bina|sistem|aplikasi|laman|bangga|hasilkan|bangun)/ug],
  [/(?<![\p{L}\p{N}])(?:present|explain|terangkan|bentangkan)/u, /(?<![\p{L}\p{N}])(?:present|explain|slide|simple|example|story|question|like a|imagine|think of|understand|bentang|terang|mudah|contoh|cerita|soalan|bayangkan|seperti|faham|ibarat)/ug],
  [/(?<![\p{L}\p{N}])(?:patient|patience|sabar)/u, /(?<![\p{L}\p{N}])(?:patien|calm|listen|explain|again|repeat|slow|sabar|tenang|dengar|terang|ulang|semula)/ug],
  [/(?<![\p{L}\p{N}])(?:(?![\p{L}\p{N}])ai(?![\p{L}\p{N}])|berubah dalam)/u, /(?<![\p{L}\p{N}])(?:ai|automat|tool|skill|chatgpt|model|change|alat|kemahiran|berubah|automatik)/ug],
]

/** Words that show the answer is about work, study or a project at all. */
const WORK_WORDS = /(?<![\p{L}\p{N}])(?:intern|developer|engineer|programm|browser|button|app(?![\p{L}\p{N}])|apps(?![\p{L}\p{N}])|file|folder|backup|cgpa|exam|dean|timetable|librar|tutorial|youtube|software|class(?![\p{L}\p{N}])|final year|jurutera|pembangun|fail(?![\p{L}\p{N}])|pengaturcaraan|kuliah|peperiksaan|kumpulan projek|project|compan|office|client|customer|user|colleague|coworker|classmate|manager|supervisor|lecturer|universit|faculty|campus|assignment|semester|degree|diploma|student|graduat|system|application|website|cod(e|ing)|data|report|database|design|product|feature|deadline|meeting|job|career|role|industry|business|sales|marketing|training|workshop|part[ -]time|shop|store|cafe|restaurant|presentation|skill|stakeholder|spreadsheet|excel|server|query|metric|service|salary|experience|position|interview|latihan industri|projek|syarikat|pejabat|pelanggan|pengguna|rakan sekerja|rakan sekelas|rakan sepasukan|pengurus|penyelia|pensyarah|universiti|fakulti|tugasan|pelajar|graduan|perisian|sistem|aplikasi|laman web|kod|laporan|pangkalan data|reka bentuk|produk|ciri|tarikh akhir|mesyuarat|kerja|kerjaya|jawatan|perniagaan|jualan|pemasaran|bengkel|kedai|pembentangan|kemahiran|pengalaman|gaji|khidmat|metrik|analisis)/ug

/** Question words that say nothing about its theme. */
const PLAIN_WORDS = new Set(
  "tell time times would made make makes thing things something someone people person work worked working kind part exactly result happened happens handle turned used using need needed want wanted different know first years example real give came come goes doing done back keep even your yours that's what's here from start next every most more less good great best well long many lots much right side around over under between where whether without another both only still same turn else away asked walk think might ceritakan satu masa apa bagaimana buat orang lain guna kerja pasukan mahu selepas semasa hasil hasilnya perlu kenapa siapa mana cuba pernah anda sesuatu seseorang terpaksa bila berapa paling beza antara supaya setiap baharu bagi boleh akan diri tentang dapat beri dibuat kepada sama kali cara ambil tahu".split(" "),
)

/** Question words are compared by their first five letters, so "decision" also finds "decisions". */
const STEM = 5

export function checkTopic(question: string, answer: string, stopwords: Set<string>): TopicMatch {
  const q = question.toLowerCase().replace(/’/g, "'")
  const a = answer.toLowerCase().replace(/’/g, "'")
  const themes = THEMES.filter(([asked]) => asked.test(q))
  const stems = q
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 3 && !stopwords.has(w) && !PLAIN_WORDS.has(w))
    .map((w) => w.slice(0, STEM))
  if (!themes.length && !stems.length) return "unknown"

  const answerStems = new Set(a.split(/[^\p{L}\p{N}]+/u).map((w) => w.slice(0, STEM)))
  const found = new Set([...themes.flatMap(([, expected]) => a.match(expected) ?? []), ...stems.filter((s) => answerStems.has(s))]).size
  const workWords = new Set(a.match(WORK_WORDS) ?? []).size
  if (found >= 3 || (found >= 1 && workWords >= 1)) return "on"
  return found >= 1 || workWords >= 2 ? "weak" : "off"
}
