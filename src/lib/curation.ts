// Curated "first 100" works, in display order.
// Key = Project Gutenberg ebook id of the primary (English) edition.
// Selected for popularity, manageable length, genre/country diversity,
// Indonesian-reader relevance and clean rights status. Admin can change the
// list at /admin; this file is the seed.

/**
 * Gutenberg ids the project has decided not to offer: translations of the Koran
 * and collections that reprint or annotate it. The ingest skips them and
 * applyCuration() removes them from an existing catalogue.
 */
export const BLOCKED: number[] = [2800, 3434, 7440, 12894, 16955, 44515, 55674, 58426];

export const CURATED: number[] = [
  // --- Pembuka: populer, ringkas, beragam -----------------------------------
  1342, // Pride and Prejudice — Austen
  11, // Alice's Adventures in Wonderland — Carroll
  84, // Frankenstein — Shelley
  1661, // The Adventures of Sherlock Holmes — Doyle
  46, // A Christmas Carol — Dickens
  1952, // The Yellow Wallpaper — Gilman
  55, // The Wonderful Wizard of Oz — Baum
  174, // The Picture of Dorian Gray — Wilde
  345, // Dracula — Stoker
  35, // The Time Machine — Wells
  36, // The War of the Worlds — Wells
  120, // Treasure Island — Stevenson
  768, // Wuthering Heights — Brontë
  158, // Emma — Austen
  161, // Sense and Sensibility — Austen
  105, // Persuasion — Austen
  45, // Anne of Green Gables — Montgomery
  514, // Little Women — Alcott
  74, // The Adventures of Tom Sawyer — Twain
  76, // Adventures of Huckleberry Finn — Twain

  // --- Fiksi & sastra -------------------------------------------------------
  64317, // The Great Gatsby — Fitzgerald
  7256, // The Gift of the Magi — O. Henry
  41, // The Legend of Sleepy Hollow — Irving
  42, // Dr Jekyll and Mr Hyde — Stevenson
  215, // The Call of the Wild — London
  910, // White Fang — London
  219, // Heart of Darkness — Conrad
  15, // Moby-Dick — Melville
  98, // A Tale of Two Cities — Dickens
  1260, // Jane Eyre — Brontë
  145, // Middlemarch — Eliot
  541, // The Age of Innocence — Wharton
  4517, // Ethan Frome — Wharton
  2413, // Madame Bovary — Flaubert
  160, // The Awakening — Chopin
  1080, // A Modest Proposal — Swift
  1184, // The Count of Monte Cristo — Dumas
  33, // The Scarlet Letter — Hawthorne
  73, // The Red Badge of Courage — Crane
  209, // The Turn of the Screw — James
  1257, // The Three Musketeers — Dumas

  // --- Misteri & horor ------------------------------------------------------
  155, // The Moonstone — Collins
  204, // The Innocence of Father Brown — Chesterton
  10007, // Carmilla — Le Fanu
  8492, // The King in Yellow — Chambers
  244, // A Study in Scarlet — Doyle
  2852, // The Hound of the Baskervilles — Doyle
  2097, // The Sign of the Four — Doyle

  // --- Anak & dongeng -------------------------------------------------------
  16, // Peter Pan — Barrie
  113, // The Secret Garden — Burnett
  146, // A Little Princess — Burnett
  2591, // Grimms' Fairy Tales — Grimm
  1597, // Andersen's Fairy Tales — Andersen
  21, // Three Hundred Aesop's Fables — Aesop / Townsend
  754, // The Story of Mankind — Van Loon
  289, // The Wind in the Willows — Grahame
  236, // The Jungle Book — Kipling
  271, // Black Beauty — Sewell

  // --- Puisi ----------------------------------------------------------------
  12242, // Poems by Emily Dickinson, Complete — Dickinson
  1322, // Leaves of Grass — Whitman
  574, // Poems of William Blake — Blake
  1934, // Songs of Innocence and of Experience — Blake
  8209, // Poems 1817 — Keats
  16950, // Goblin Market and Other Poems — Rossetti
  1065, // The Raven — Poe

  // --- Drama & teater -------------------------------------------------------
  844, // The Importance of Being Earnest — Wilde
  2542, // A Doll's House — Ibsen
  3825, // Pygmalion — Shaw
  1929, // The School for Scandal — Sheridan
  383, // She Stoops to Conquer — Goldsmith
  790, // Lady Windermere's Fan — Wilde

  // --- Filsafat & agama -----------------------------------------------------
  2680, // Meditations — Marcus Aurelius
  1232, // The Prince — Machiavelli
  34901, // On Liberty — Mill
  4363, // Beyond Good and Evil — Nietzsche
  59, // Discourse on the Method — Descartes
  1998, // Thus Spake Zarathustra — Nietzsche
  1653, // The Imitation of Christ — Thomas à Kempis
  2388, // The Song Celestial (Bhagavad Gita) — Arnold
  3296, // The Confessions of St. Augustine — Augustine

  // --- Sejarah, biografi, sosial --------------------------------------------
  35461, // A Short History of the World — Wells
  7142, // The History of the Peloponnesian War — Thucydides
  2131, // An Account of Egypt — Herodotus
  18, // The Federalist Papers — Hamilton, Jay, Madison
  71, // On the Duty of Civil Disobedience — Thoreau
  205, // Walden — Thoreau
  148, // The Autobiography of Benjamin Franklin — Franklin
  23, // Narrative of the Life of Frederick Douglass — Douglass
  2376, // Up from Slavery — Washington
  11030, // Incidents in the Life of a Slave Girl — Jacobs
  61, // The Communist Manifesto — Marx & Engels

  // --- Sains & petualangan --------------------------------------------------
  1228, // On the Origin of Species — Darwin
  944, // The Voyage of the Beagle — Darwin
  2530, // The Malay Archipelago, Vol. 1 — Wallace
  14474, // The Chemical History of a Candle — Faraday
  164, // Twenty Thousand Leagues under the Sea — Verne
  18857, // A Journey to the Centre of the Earth — Verne
  103, // Around the World in Eighty Days — Verne
  139, // The Lost World — Doyle
  128, // The Arabian Nights Entertainments — Lang
];

/** Short Indonesian descriptions (editorial blurbs) for curated works. */
export const DESCRIPTIONS: Record<number, string> = {
  // --- Nusantara (judul aslinya Belanda) ---
  35220: "Surat-surat Raden Ajeng Kartini kepada sahabat-sahabatnya, 1899–1904: tentang pingitan, pendidikan perempuan, dan cita-cita bagi bangsanya. Diterjemahkan dari teks asli Belanda.",
  11024: "Max Havelaar, pejabat Belanda di Lebak, Banten, menentang penindasan rakyat di bawah tanam paksa. Di dalamnya ada kisah Saijah dan Adinda. Novel yang mengguncang Belanda.",
  67219: "Residen Van Oudijck percaya pada akal dan kekuasaan, sampai kejadian ganjil mengguncang rumahnya di Jawa. Novel Couperus tentang rapuhnya kekuasaan kolonial.",
  66167: "Roman sejarah Melati van Java tentang Untung Surapati, budak yang melawan VOC dan menjadi penguasa di Jawa Timur.",
  65832: "Nasib Dalima, seorang pengasuh di Jawa, terjerat dalam perdagangan candu yang menguntungkan pemerintah kolonial. Roman yang ditulis untuk menggugat bisnis opium.",
  45017: "Roman karya E. F. E. Douwes Dekker, tokoh pergerakan yang kelak bernama Danudirja Setiabudi, tentang petani Jawa berhadapan dengan perkebunan dan dividen.",
  18016: "Letusan Krakatau 1883 dan akibatnya, ditulis oleh seorang insinyur Belanda.",
  65660: "Brosur J. van den Brand yang membongkar perlakuan terhadap kuli kontrak di perkebunan Deli, Sumatra Timur.",
  65681: "Lanjutan brosur Van den Brand tentang kuli kontrak di Deli, Sumatra Timur.",
  52477: "Franz Junghuhn, penjelajah dan naturalis, menulis tentang pedalaman Jawa, penduduknya, alamnya, dan agama dalam bentuk kisah dan percakapan.",
  54810: "Snouck Hurgronje, penasihat pemerintah kolonial, tentang Islam dan kebijakan Belanda di Hindia. Sumber penting untuk memahami cara pandang penjajah.",
  41060: "Surat-surat satir Multatuli, disertai tulisannya tentang kerja bebas di Hindia Belanda.",
  64987: "Cerita-cerita tentang kehidupan perempuan desa di Jawa karya Marie Ovink-Soer, sahabat dan teman surat-menyurat Kartini.",
  28259: "Catatan Augusta de Wit tentang alam dan manusia di Hindia Belanda.",
  50638: "Cerita Augusta de Wit tentang perjumpaan seorang Belanda dengan pemain suling di desa Jawa.",
  74781: "Cerita-cerita Augusta de Wit yang berlatar Hindia Belanda.",
  66666: "Roman P. A. Daum tentang cinta, iri hati, dan guna-guna di kalangan Eropa di Hindia Belanda.",
  67307: "Roman P. A. Daum berlatar masyarakat Hindia Belanda abad ke-19.",
  69040: "Roman P. A. Daum tentang naik-turunnya nasib keluarga Eropa di Hindia Belanda abad ke-19.",
  43704: "Cerita sejarah Pieter Louwerse tentang penanaman kekuasaan Belanda di Sulawesi, dari sudut pandang Belanda.",
  67054: "Kisah perjalanan Perelaer menembus Kalimantan dari selatan ke utara, di tengah masyarakat Dayak.",
  73896: "Kisah dan legenda tentang manusia dan harimau, dikumpulkan oleh pejabat kolonial L. C. Westenenk.",
  48449: "Esai dan catatan perjalanan Henri Borel di Hindia Belanda dan Singapura.",
  23862: "Tulisan tahun 1908 tentang Merauke dan penjelajahan Papua bagian selatan.",
  67013: "Sketsa kehidupan tentara kolonial di Hindia Belanda oleh August Prell.",
  1342: "Elizabeth Bennet dan Mr. Darcy dalam komedi kelas sosial paling terkenal dalam sastra Inggris: kesombongan bertemu prasangka, dan cinta tumbuh di antara keduanya.",
  11: "Alice jatuh ke lubang kelinci dan masuk ke dunia ajaib penuh makhluk aneh, permainan kata, dan logika yang terbalik. Dongeng Carroll yang jenaka sekaligus nakal.",
  84: "Victor Frankenstein menciptakan makhluk hidup dari potongan tubuh, lalu meninggalkannya. Kisah gotik tentang ambisi, kesepian, dan tanggung jawab seorang pencipta.",
  1661: "Dua belas kasus pertama Sherlock Holmes dan Dr. Watson, termasuk Skandal di Bohemia dan Pita Berbintik. Pintu masuk sempurna ke dunia detektif paling tersohor.",
  46: "Si kikir Ebenezer Scrooge dikunjungi tiga roh Natal dalam satu malam. Kisah klasik tentang kesempatan kedua yang hangat dan tajam sekaligus.",
  1952: "Seorang perempuan dikurung di kamar berlapis kertas kuning dan perlahan melihat sosok di balik polanya. Cerita pendek ikonik tentang kesehatan mental dan penindasan.",
  55: "Dorothy terhempas badai ke Negeri Oz dan harus menemukan Penyihir Agung bersama tiga sahabat baru: Orang-orangan Sawah, Manusia Kaleng, dan Singa Pengecut.",
  174: "Sebuah potret membuat Dorian Gray tetap muda sementara dosa-dosanya menua di kanvas. Novel tentang keindahan, kesombongan, dan harga sebuah keabadian.",
  345: "Vampir Count Dracula pindah dari Transilvania ke Inggris, dan sekelompok orang berusaha menghentikannya. Novel epistoler yang melahirkan ikon horor modern.",
  35: "Seorang penjelajah waktu melompat ke tahun 802.701 dan menemukan masa depan yang jauh dari utopia. Fiksi ilmiah klasik tentang kelas, kemunduran, dan harapan.",
  36: "Tentara Mars mendarat di Inggris dan menghancurkan peradaban manusia dari pedesaan Surrey. Salah satu novel invasi alien pertama dan paling berpengaruh.",
  120: "Jim Hawkins menemukan peta harta karun, lalu berlayar bersama Long John Silver dan kru bajak laut yang tak bisa dipercaya. Petualangan laut yang tak lekang waktu.",
  768: "Cinta Heathcliff dan Catherine di tanah lapang Yorkshire yang berangin: penuh dendam, obsesi, dan gairah yang menghancurkan dua keluarga.",
  158: "Emma Woodhouse yakin dirinya pandai menjodohkan orang lain, padahal selalu salah. Komedi sosial Austen yang paling jenaka tentang niat baik dan kesombongan.",
  161: "Dua kakak beradik, Elinor yang tenang dan Marianne yang meledak-ledak, menghadapi cinta, kehilangan, dan uang. Novel Austen tentang akal dan perasaan.",
  105: "Anne Elliot telah melewatkan cinta masa mudanya. Bertahun-tahun kemudian, ia bertemu lagi dan belajar bahwa kesempatan kedua mungkin masih ada.",
  45: "Anne Shirley yang banyak bicara dan berimajinasi tinggi datang sebagai anak angkat ke Green Gables. Kisah tumbuh dewasa yang manis dan ceria.",
  514: "Empat bersaudari March tumbuh di masa Perang Saudara Amerika: Meg, Jo, Beth, dan Amy, masing-masing mengejar mimpi dan cinta dengan caranya sendiri.",
  74: "Tom Sawyer menyaksikan pembunuhan, bersaksi di pengadilan, dan menghadapi Injun Joe di gua. Masa kecil di tepi Sungai Mississippi yang penuh kelucuan dan bahaya.",
  76: "Huck Finn melarikan diri bersama Jim, budak yang ingin merdeka, menyusuri Sungai Mississippi. Novel tentang persahabatan dan hati nurani yang melawan zamannya.",
  64317: "Jay Gatsby menggelar pesta mewah demi merebut kembali cinta masa lalunya, Daisy Buchanan. Potret mimpi Amerika yang gemerlap dan getir.",
  7256: "Della dan Jim hanya punya sedikit uang untuk hadiah Natal, tetapi masing-masing mengorbankan harta paling berharganya. Cerita pendek O. Henry yang terkenal.",
  41: "Guru sekolah Ichabod Crane bersaing dengan Brom Bones memperebutkan Katrina, lalu berjumpa Penunggang Kuda Tanpa Kepala. Cerita rakyat Amerika yang klasik.",
  42: "Pengacara London Utterson menyelidiki hubungan aneh Dr. Jekyll dengan Edward Hyde yang kejam. Kisah tentang sisi gelap manusia yang melahirkan istilah 'Jekyll dan Hyde'.",
  215: "Buck, anjing penjaga yang dimanjakan, diculik dan dijual ke Yukon pada masa demam emas. Kisah tentang bertahan hidup, kesetiaan, dan panggilan alam liar.",
  910: "White Fang, anjing berdarah serigala, berjuang dari hutan Kanada yang kejam menuju kehidupan bersama manusia. Kebalikan kisah The Call of the Wild, dituturkan dari sudut pandang hewan.",
  219: "Marlow menyusuri Sungai Kongo dan menyaksikan kerakusan dan kekejaman kolonial di jantung Afrika. Novela Conrad tentang moralitas dan kegelapan.",
  15: "Kapten Ahab memburu paus putih Moby-Dick dengan obsesi yang membakar seluruh kapalnya. Epik laut tentang takdir, persaudaraan, dan kesia-siaan manusia.",
  98: "Dr. Manette dibebaskan dari penjara Bastille, dan kisah cinta putrinya terjalin dengan Revolusi Prancis. Dickens tentang pengorbanan dan kebangkitan.",
  1260: "Jane Eyre, yatim piatu yang tegar, menjadi pengasuh di Thornfield Hall dan jatuh cinta pada Mr. Rochester yang menyimpan rahasia. Novel gotik dengan tokoh perempuan yang berani menentukan jalannya sendiri.",
  145: "Dorothea Brooke dan Tertius Lydgate berjuang mewujudkan cita-cita di kota kecil Inggris. Karya George Eliot tentang idealisme, pernikahan, dan kompromi.",
  541: "Newland Archer hendak menikah dengan May Welland ketika Countess Olenska kembali ke New York. Novel Wharton tentang norma kelas atas dan cinta yang terhalang.",
  4517: "Petani Ethan Frome terikat pernikahan tanpa cinta dengan Zeena, lalu kehadiran Mattie mengubah segalanya. Novela tragis di pedesaan Massachusetts bersalju.",
  2413: "Emma Bovary, istri dokter desa, mendambakan kehidupan mewah dan cinta menggebu seperti dalam novel yang ia baca. Pelopor realisme sastra yang mengguncang zamannya.",
  160: "Edna Pontellier mulai menyadari hasrat dan kebebasannya di liburan musim panas di Louisiana. Novel Chopin tentang kebangkitan perempuan.",
  1080: "Swift mengusulkan solusi mengerikan untuk kemiskinan Irlandia dengan nada satir yang serius. Esai pendek yang tajam tentang ketidakadilan sosial.",
  1184: "Edmond Dantès dikhianati, dipenjara tanpa alasan, lalu melarikan diri dan menjadi kaya raya untuk membalas dendam. Petualangan pembalasan paling memuaskan.",
  33: "Hester Prynne dihukum memakai huruf A di dadanya karena perzinahan di kota Puritan Boston. Novel tentang rasa bersalah, penebusan, dan masyarakat yang menghakimi.",
  73: "Henry Fleming, tentara muda Perang Saudara, berhadapan dengan ketakutan dan keberanian di medan perang. Novel perang yang jujur tentang rasa takut.",
  209: "Seorang pengasuh muda diminta mengurus dua anak yatim di rumah tua Bly, lalu melihat sosok-sosok tak dikenal di menara. Novela hantu yang ambigu.",
  1257: "D'Artagnan muda datang ke Paris dan bergabung dengan tiga pengawal raja yang paling mahir: Athos, Porthos, dan Aramis. Petualangan, duel, dan persahabatan.",
  155: "Sebuah berlian kuning hilang dari rumah Rachel Verinder pada malam ulang tahunnya. Salah satu novel detektif berbahasa Inggris yang paling awal.",
  204: "Pastor detektif kecil yang rendah hati memecahkan kejahatan dengan kearifan dan humor. Kumpulan cerita pertama tentang Father Brown.",
  10007: "Laura diserang dan diisap darahnya oleh Carmilla, perempuan misterius yang menjadi tamu di puri ayahnya. Novela vampir yang mendahului Dracula.",
  8492: "Sebuah naskah drama terlarang membawa pembacanya pada kegilaan, dan seorang raja dalam jubah kuning mengintai di baliknya. Cerita-cerita aneh penuh suasana.",
  244: "Kasus pertama Sherlock Holmes dan Dr. Watson: mayat di rumah kosong dengan kata 'RACHE' di dinding. Awal persahabatan detektif paling terkenal.",
  2852: "Anjing hitam raksasa diduga menghantui keluarga Baskerville di padang gambut Devon. Holmes dan Watson mengungkap legenda dan pembunuhan di baliknya.",
  2097: "Harta karun Agra hilang, dan Holmes serta Watson menelusuri pembunuhan di London. Novel kedua Sherlock Holmes, tempat Watson bertemu calon istrinya.",
  16: "Peter Pan, anak yang tak pernah tumbuh dewasa, membawa Wendy dan adik-adiknya ke Neverland untuk bertarung dengan Kapten Hook. Petualangan abadi tentang masa kecil.",
  113: "Mary Lennox yang manja dikirim ke rumah pamannya dan menemukan taman terkunci. Rahasia taman itu mengubah hidupnya dan sepupunya.",
  146: "Sara Crewe yang kaya mendadak jatuh miskin di sekolah asrama, tetapi tetap bermartabat dan berimajinasi. Kisah klasik tentang ketangguhan hati.",
  2591: "Kumpulan dongeng Grimm yang telah membentuk dunia cerita anak: Putih Salju, Cinderella, Hansel dan Gretel, dan banyak lagi dalam versi aslinya yang lebih tajam.",
  1597: "Dongeng-dongeng Hans Christian Andersen dalam terjemahan klasik: Putri Duyung Kecil, Gadis Kecil Penjual Korek Api, dan kisah-kisah pahit-manis lainnya.",
  21: "Tiga ratus fabel Aesop dalam terjemahan George Fyler Townsend: rubah dan anggur, serigala dan anak domba, kura-kura dan kelinci, dengan moral yang ringkas dan tajam.",
  754: "Sejarah dunia dalam cerita yang mengalir dari zaman purba sampai Perang Dunia I: bagaimana manusia berpikir, berperang, dan menciptakan peradaban.",
  289: "Tikus Tanah meninggalkan liangnya dan menemukan kehidupan di tepi Sungai, dan Katak yang nekat selalu mendapat masalah. Kisah persahabatan yang lembut di pedesaan Inggris.",
  236: "Mowgli si anak hutan dibesarkan oleh serigala dan berguru pada Baloo dan Bagheera, sementara Shere Khan mengincarnya. Kumpulan cerita yang liar dan puitis.",
  271: "Kuda hitam cantik bernama Black Beauty menceritakan perjalanan hidupnya, dari kandang nyaman ke pekerjaan berat di London. Kisah klasik tentang kebaikan pada hewan.",
  12242: "Puisi-puisi pendek Emily Dickinson tentang alam, kematian, cinta, dan keabadian dalam gaya yang khas dan padat.",
  1322: "Kumpulan sajak Walt Whitman yang merayakan tubuh, alam, dan demokrasi Amerika dengan suara bebas yang revolusioner.",
  574: "Sajak-sajak William Blake tentang kepolosan masa kanak-kanak, belas kasih, dan dunia yang dilihat dengan mata seorang visioner.",
  1934: "Dua kumpulan sajak Blake yang paling terkenal, mempertemukan kepolosan masa kanak-kanak dengan pahitnya pengalaman dalam bait-bait sederhana.",
  8209: "Kumpulan puisi pertama Keats, berisi soneta dan sajak tentang alam, persahabatan, dan kecintaan pada puisi.",
  16950: "Goblin Market dan sajak-sajak Christina Rossetti: indah, berirama, dan menyimpan tema yang gelap tentang godaan dan pengorbanan.",
  1065: "Burung gagak malam mengunjungi seorang lelaki yang berduka dan hanya bisa berkata 'Tidak pernah lagi'. Puisi naratif paling terkenal Edgar Allan Poe.",
  844: "Dua pria memakai nama Ernest demi lepas dari kewajiban sosial, lalu bertemu dua perempuan yang sama-sama terobsesi nama itu. Komedi cerdas Oscar Wilde.",
  2542: "Nora Helmer hidup nyaman di 'rumah boneka', tetapi kebohongan kecil membawanya pada kesadaran tentang dirinya sendiri. Drama Ibsen tentang emansipasi perempuan.",
  3825: "Profesor Higgins bertaruh melatih gadis penjual bunga Eliza Doolittle menjadi berbicara seperti bangsawan. Komedi Shaw tentang bahasa, kelas, dan identitas.",
  1929: "Rumor, gosip, dan topeng kemunafikan di lingkaran atas London. Komedi klasik Richard Brinsley Sheridan tentang kehormatan yang mudah goyah.",
  383: "Dua pria muda mengunjungi rumah pedesaan dan mengiranya sebuah penginapan, lalu menyangka putri tuan rumah sebagai pelayan. Komedi salah paham karya Oliver Goldsmith.",
  790: "Seorang istri curiga suaminya berselingkuh, dan sebuah kipas tangan yang tertinggal hampir membongkar rahasia. Drama Oscar Wilde tentang gosip dan kejujuran.",
  1232: "Nasihat blak-blakan dari Firenze abad ke-16 tentang cara merebut dan mempertahankan kekuasaan. Ringkas, tajam, dan masih diperdebatkan.",
  2680: "Catatan harian Kaisar Romawi tentang hidup yang baik: kendali diri, kewajaran, dan menerima takdir. Filsafat Stoa yang masih relevan hari ini.",
  34901: "John Stuart Mill membela kebebasan individu dari tekanan mayoritas dan negara. Salah satu pembelaan klasik paling berpengaruh atas kebebasan berpendapat.",
  4363: "Nietzsche membongkar moralitas budak, kehendak untuk berkuasa, dan prasangka para filsuf dalam aforisme yang tajam. Tantangan bagi setiap pembaca filsafat.",
  59: "Descartes mempertanyakan segala hal untuk menemukan dasar pengetahuan yang pasti: 'saya berpikir, maka saya ada'. Awal filsafat modern.",
  1998: "Zarathustra turun gunung untuk mengajar tentang manusia unggul (Übermensch), kematian Tuhan, dan kehendak untuk berkuasa. Karya paling puitis dan provokatif Nietzsche.",
  1653: "Empat buku renungan Thomas à Kempis tentang mengikuti Kristus dalam hidup sehari-hari. Klasik spiritual yang dibaca selama berabad-abad.",
  2388: "Bhagavad Gita dalam terjemahan puitis Edwin Arnold: percakapan Arjuna dan Kresna tentang tugas, pengabdian, dan makna hidup.",
  3296: "Pengakuan St. Agustinus: perjalanan jiwa dari kegelisahan dan dosa menuju pertobatan, ditulis dengan kejujuran yang mengejutkan.",
  35461: "H. G. Wells menceritakan sejarah dunia dari terbentuknya bumi sampai Perang Dunia I. Pengantar sejarah yang ringkas dan memikat.",
  7142: "Thucydides mencatat Perang Peloponnesos antara Athena dan Sparta, termasuk pidato Pericles dan wabah di Athena. Salah satu karya sejarah paling mendasar.",
  2131: "Herodotus menulis tentang Mesir kuno: Sungai Nil, piramida, adat istiadat, dan para firaun. Sejarah sebagai cerita yang memikat.",
  18: "Delapan puluh lima esai Hamilton, Jay, dan Madison yang memperjuangkan Konstitusi Amerika Serikat. Landasan pemikiran tentang konstitusionalisme dan kebebasan.",
  71: "Thoreau menolak membayar pajak yang mendukung perbudakan dan perang, lalu menjelaskan mengapa hati nurani harus mendahului hukum. Esai klasik tentang pembangkangan sipil.",
  205: "Thoreau hidup dua tahun di kabin tepi Danau Walden dan menuliskan renungan tentang alam, kesederhanaan, dan kemandirian. Manifesto hidup sederhana.",
  148: "Autobiografi Benjamin Franklin: dari percetakan di Philadelphia menjadi ilmuwan, diplomat, dan negarawan. Kisah disiplin diri dan keberhasilan yang khas Amerika.",
  23: "Frederick Douglass menceritakan kelahirannya sebagai budak, perjuangannya belajar membaca, dan pelariannya menuju kebebasan. Kesaksian yang mengguncang.",
  2376: "Booker T. Washington menceritakan bagaimana ia bangkit dari budak menjadi pendiri Tuskegee Institute. Kisah tentang pendidikan, kerja keras, dan kesabaran.",
  11030: "Harriet Jacobs menceritakan tujuh tahun bersembunyi di loteng sempit demi anak-anaknya. Kesaksian perempuan budak yang berani dan menyayat.",
  61: "Manifesto Partai Komunis karya Marx dan Engels: sejarah sebagai perjuangan kelas dan seruan untuk menggulingkan kapitalisme. Pamflet paling berpengaruh abad ke-19.",
  1228: "Darwin menjelaskan seleksi alam dan evolusi makhluk hidup berdasarkan pengamatannya. Buku yang mengubah cara manusia memahami asal-usul spesies.",
  944: "Catatan perjalanan Darwin di HMS Beagle: dari Amerika Selatan, Galapagos, sampai Australia, tempat benih teori evolusi tumbuh.",
  2530: "Alfred Russel Wallace menjelajahi Nusantara dan mencatat orangutan, burung cenderawasih, serta keajaiban alam Indonesia. Klasik perjalanan dan ilmu alam.",
  14474: "Kuliah Michael Faraday tentang lilin: bagaimana ia menyala, terbakar, dan mati. Pengantar sains yang sederhana, elegan, dan penuh keajaiban.",
  164: "Kapten Nemo dan kapal selam Nautilus membawa Profesor Aronnax menyusuri dasar samudra. Petualangan fiksi ilmiah bawah laut yang mendahului zamannya.",
  18857: "Profesor Lidenbrock menemukan manuskrip rahasia dan memimpin ekspedisi ke pusat bumi lewat kawah gunung berapi Islandia. Petualangan klasik Jules Verne.",
  103: "Phileas Fogg bertaruh bahwa ia bisa mengelilingi dunia dalam 80 hari, dengan pelayan Passepartout di sisinya. Petualangan lincah penuh kejutan di setiap benua.",
  139: "Profesor Challenger membawa ekspedisi ke dataran tinggi Amazon yang dihuni dinosaurus dan manusia purba. Petualangan fiksi ilmiah Arthur Conan Doyle.",
  128: "Kisah Seribu Satu Malam dalam penceritaan ulang Andrew Lang: Aladdin, Sinbad, dan Syahrazad yang bercerita setiap malam demi bertahan hidup.",
};

/**
 * Year each curated book was first published (not the Project Gutenberg release
 * year). `label` is used when a single year would mislead: serials, plays,
 * ancient texts. Compiled from the book summaries in Project Gutenberg's
 * catalogue records and checked by hand; correct entries here, then run
 * `bun run curation`.
 */
export const ORIGINAL_YEARS: Record<number, { year: number; label?: string }> = {
  35220: { year: 1911 }, // Door duisternis tot licht
  11024: { year: 1860 }, // Max Havelaar
  67219: { year: 1900 }, // De stille kracht
  65832: { year: 1886 }, // Baboe Dalima
  65660: { year: 1902 }, // De millioenen uit Deli
  49843: { year: 1817 }, // The History of Java
  16768: { year: 1783 }, // The History of Sumatra
  2539: { year: 1869 },
  1342: { year: 1813 },
  11: { year: 1865 },
  84: { year: 1818 },
  1661: { year: 1892 },
  46: { year: 1843 },
  1952: { year: 1892 },
  55: { year: 1900 },
  174: { year: 1890 },
  345: { year: 1897 },
  35: { year: 1895 },
  36: { year: 1898 },
  120: { year: 1883 },
  768: { year: 1847 },
  158: { year: 1815 },
  161: { year: 1811 },
  105: { year: 1817 },
  45: { year: 1908 },
  514: { year: 1868, label: "1868–1869" },
  74: { year: 1876 },
  76: { year: 1884 },
  64317: { year: 1925 },
  7256: { year: 1905 },
  41: { year: 1820 },
  42: { year: 1886 },
  215: { year: 1903 },
  910: { year: 1906 },
  219: { year: 1899 },
  15: { year: 1851 },
  98: { year: 1859 },
  1260: { year: 1847 },
  145: { year: 1871, label: "1871–1872" },
  541: { year: 1920 },
  4517: { year: 1911 },
  2413: { year: 1857 },
  160: { year: 1899 },
  1080: { year: 1729 },
  1184: { year: 1844, label: "1844–1846" },
  33: { year: 1850 },
  73: { year: 1895 },
  209: { year: 1898 },
  1257: { year: 1844 },
  155: { year: 1868 },
  204: { year: 1911 },
  10007: { year: 1872 },
  8492: { year: 1895 },
  244: { year: 1887 },
  2852: { year: 1902 },
  2097: { year: 1890 },
  16: { year: 1911 },
  113: { year: 1911 },
  146: { year: 1905 },
  2591: { year: 1812 },
  1597: { year: 1835, label: "mulai 1835" },
  21: { year: 1867, label: "terjemahan 1867; fabel abad ke-6 SM" },
  754: { year: 1921 },
  289: { year: 1908 },
  236: { year: 1894 },
  271: { year: 1877 },
  12242: { year: 1890, label: "1890–1896" },
  1322: { year: 1855 },
  574: { year: 1789, label: "1789–1794" },
  1934: { year: 1794 },
  8209: { year: 1817 },
  16950: { year: 1875 },
  1065: { year: 1845 },
  844: { year: 1895, label: "1895 (pentas perdana)" },
  2542: { year: 1879 },
  3825: { year: 1913, label: "1913 (pentas perdana)" },
  1929: { year: 1777, label: "1777 (pentas perdana)" },
  383: { year: 1773 },
  790: { year: 1892, label: "1892 (pentas perdana)" },
  1232: { year: 1532 },
  2680: { year: 180, label: "sekitar 170–180 M" },
  34901: { year: 1859 },
  4363: { year: 1886 },
  59: { year: 1637 },
  1998: { year: 1883, label: "1883–1885" },
  1653: { year: 1418, label: "sekitar 1418–1427" },
  2388: { year: 1885, label: "terjemahan 1885; teks kuno" },
  3296: { year: 400, label: "sekitar 397–400 M" },
  35461: { year: 1922 },
  7142: { year: -411, label: "abad ke-5 SM" },
  2131: { year: -430, label: "abad ke-5 SM" },
  18: { year: 1787, label: "1787–1788" },
  71: { year: 1849 },
  205: { year: 1854 },
  148: { year: 1791 },
  23: { year: 1845 },
  2376: { year: 1901 },
  11030: { year: 1861 },
  61: { year: 1848 },
  1228: { year: 1859 },
  944: { year: 1839 },
  2530: { year: 1869 },
  14474: { year: 1861 },
  164: { year: 1869, label: "1869–1870" },
  18857: { year: 1864 },
  103: { year: 1872 },
  139: { year: 1912 },
  128: { year: 1898 },
};

/** Confirmed official Indonesian translations (title lookup). Keep small and sourced. */
export interface OfficialTitleSeed {
  gutenbergId: number;
  title: string;
  source: string;
  sourceUrl?: string;
  notes?: string;
}
export const OFFICIAL_TITLES: OfficialTitleSeed[] = [
  {
    gutenbergId: 35220,
    title: "Habis Gelap Terbitlah Terang",
    source: "Judul terbitan Balai Pustaka",
    sourceUrl: "https://id.wikipedia.org/wiki/Habis_Gelap_Terbitlah_Terang",
    notes: "Judul Indonesia yang dikenal luas. Terjemahan di situs ini baru, dari teks Belanda.",
  },
  {
    gutenbergId: 11024,
    title: "Max Havelaar",
    source: "Judul edisi Indonesia yang beredar",
    notes: "Terjemahan di situs ini baru, dari teks Belanda.",
  },
  {
    gutenbergId: 1952,
    title: "Kertas Dinding Kuning",
    source: "Pengecekan tim (prototipe)",
    notes: "Judul edisi Indonesia yang dipakai pada prototipe.",
  },
  {
    gutenbergId: 11,
    title: "Petualangan Alice di Negeri Ajaib",
    source: "Katalog penerbit Indonesia (Gramedia Pustaka Utama)",
    notes: "Judul edisi terjemahan Indonesia yang beredar.",
  },
  {
    gutenbergId: 1661,
    title: "Petualangan Sherlock Holmes",
    source: "Katalog penerbit Indonesia",
    notes: "Judul edisi terjemahan Indonesia yang beredar.",
  },
];

/** Main genre where Project Gutenberg's subjects do not lead to the obvious shelf. Keyed by Gutenberg ID. */
export const CURATED_GENRES: Record<number, string> = {
  16: "anak", // Peter Pan
  46: "fiksi", // A Christmas Carol
  59: "filsafat", // Discourse on the Method
  74: "fiksi", // Tom Sawyer
  76: "fiksi", // Huckleberry Finn
  128: "anak", // Arabian Nights
  209: "misteri", // The Turn of the Screw
  2388: "agama", // Bhagavad-Gita
  35: "fiksi", // The Time Machine
  36: "fiksi", // The War of the Worlds
  37106: "fiksi", // Little Women
};
