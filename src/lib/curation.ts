// Curated "first 100" works, in display order.
// Key = Project Gutenberg ebook id of the primary (English) edition.
// Selected for popularity, manageable length, genre/country diversity,
// Indonesian-reader relevance and clean rights status. Admin can change the
// list at /admin; this file is the seed.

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
  147, // Emma — Austen
  150, // Sense and Sensibility — Austen
  100, // Persuasion — Austen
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
  34901, // On Liberty — Mill
  4363, // Beyond Good and Evil — Nietzsche
  59, // Discourse on the Method — Descartes
  1998, // Thus Spake Zarathustra — Nietzsche
  1653, // The Imitation of Christ — Thomas à Kempis
  2800, // The Koran (Rodwell translation) — Rodwell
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
  1342: "Elizabeth Bennet dan Mr. Darcy dalam komedi kelas sosial paling terkenal dalam sastra Inggris: kesombongan bertemu prasangka, dan cinta tumbuh di antara keduanya.",
  11: "Alice jatuh ke lubang kelinci dan masuk ke dunia ajaib penuh makhluk aneh, permainan kata, dan logika yang terbalik. Dongeng Carroll yang jenaka sekaligus nakal.",
  84: "Victor Frankenstein menciptakan makhluk hidup dari potongan tubuh, lalu meninggalkannya. Kisah gotik tentang ambisi, kesepian, dan tanggung jawab seorang pencipta.",
  1661: "Dua belas kasus pertama Sherlock Holmes dan Dr. Watson, termasuk Skandal di Bohemia dan Pita Berbintik. Pintu masuk sempurna ke dunia detektif paling tersohor.",
  46: "Si kikir Ebenezer Scrooge dikunjungi tiga roh Natal dalam satu malam. Kisah klasik tentang kesempatan kedua yang hangat dan tajam sekaligus.",
  1952: "Seorang perempuan dikurung di kamar berlapis kertas kuning dan perlahan melihat sosok di balik polanya. Cerita pendek ikonik tentang kesehatan mental dan penindasan.",
  55: "Dorothy terhempas badai ke Negeri Oz dan harus menemukan Penyihir Agung bersama tiga sahabat baru: Orang-orangan Sawah, Manusia Kaleng, dan Singa Pengecut.",
  174: "Sebuah potret membuat Dorian Gray tetap muda sementara dosa-dosanya menua di kanvas. Novel tentang keindahan, kesia-siaan, dan harga dari abadi muda.",
  345: "Vampir Count Dracula pindah dari Transilvania ke Inggris, dan sekelompok orang berusaha menghentikannya. Novel epistoler yang melahirkan ikon horor modern.",
  35: "Seorang penjelajah waktu melompat ke tahun 802.701 dan menemukan masa depan yang jauh dari utopia. Fiksi ilmiah klasik tentang kelas, kemunduran, dan harapan.",
  36: "Tentara Mars mendarat di Inggris dan menghancurkan peradaban manusia dari pedesaan Surrey. Salah satu novel invasi alien pertama dan paling berpengaruh.",
  120: "Jim Hawkins menemukan peta harta karun, lalu berlayar bersama Long John Silver dan kru bajak laut yang tak bisa dipercaya. Petualangan laut yang tak lekang waktu.",
  768: "Cinta Heathcliff dan Catherine di padang rumput Yorkshire yang berangin: penuh dendam, obsesi, dan gairah yang menghancurkan dua keluarga.",
  147: "Emma Woodhouse yakin dirinya pandai menjodohkan orang lain, padahal selalu salah. Komedi sosial Austen yang paling jenaka tentang niat baik dan kesombongan.",
  150: "Dua kakak beradik, Elinor yang tenang dan Marianne yang meledak-ledak, menghadapi cinta, kehilangan, dan uang. Novel Austen tentang akal dan perasaan.",
  100: "Anne Elliot telah melewatkan cinta masa mudanya. Bertahun-tahun kemudian, ia bertemu lagi dan belajar bahwa kesempatan kedua mungkin masih ada.",
  45: "Anne Shirley yang banyak bicara dan berimajinasi tinggi datang sebagai anak angkat ke Green Gables. Kisah tumbuh dewasa yang manis dan ceria.",
  514: "Empat bersaudari March tumbuh di masa Perang Saudara Amerika: Meg, Jo, Beth, dan Amy, masing-masing mengejar mimpi dan cinta dengan caranya sendiri.",
  74: "Tom Sawyer menyaksikan pembunuhan, bersaksi di pengadilan, dan menghadapi Injun Joe di gua. Masa kecil di tepi Sungai Mississippi yang penuh kelucuan dan bahaya.",
  76: "Huck Finn melarikan diri bersama Jim, budak yang ingin merdeka, menyusuri Sungai Mississippi. Novel tentang persahabatan dan hati nurani yang melawan zamannya.",
  64317: "Jay Gatsby menggelar pesta mewah demi merebut kembali cinta masa lalunya, Daisy Buchanan. Potret mimpi Amerika yang gemerlap dan getir.",
  7256: "Della dan Jim hanya punya sedikit uang untuk hadiah Natal, tetapi masing-masing mengorbankan harta paling berharganya. Cerita pendek O. Henry yang terkenal.",
  41: "Guru sekolah Ichabod Crane bersaing dengan Brom Bones memperebutkan Katrina, lalu berjumpa Penunggang Kuda Tanpa Kepala. Cerita rakyat Amerika yang klasik.",
  42: "Pengacara London Utterson menyelidiki hubungan aneh Dr. Jekyll dengan Edward Hyde yang kejam. Kisah tentang sisi gelap manusia yang melahirkan istilah 'Jekyll dan Hyde'.",
  215: "Buck, anjing penjaga yang dimanjakan, diculik dan dijual ke Yukon pada masa demam emas. Kisah tentang bertahan hidup, kesetiaan, dan kembali ke alam liar.",
  910: "Serigala hibrida White Fang berjuang dari hutan Kanada yang kejam menuju kehidupan bersama manusia. Cermin dari Call of the Wild yang dituturkan dari sudut pandang hewan.",
  219: "Marlow menyusuri Sungai Kongo dan menyaksikan kehijauan Afrika yang memesona sekaligus kerakusan kolonial. Novela Conrad tentang moralitas dan kegelapan.",
  15: "Kapten Ahab memburu paus putih Moby-Dick dengan obsesi yang membakar seluruh kapalnya. Epik laut tentang takdir, persaudaraan, dan kesia-siaan manusia.",
  98: "Dr. Manette dibebaskan dari penjara Bastille, dan kisah cinta putrinya terjalin dengan Revolusi Prancis. Dickens tentang pengorbanan dan kebangkitan.",
  1260: "Jane Eyre, yatim piatu yang tegar, menjadi pengasuh di Thornfield Hall dan jatuh cinta pada Mr. Rochester yang menyimpan rahasia. Novel gotik dan feministik.",
  145: "Dorothea Brooke dan Tertius Lydgate berjuang mewujudkan cita-cita di kota kecil Inggris. Karya George Eliot tentang idealisme, pernikahan, dan kompromi.",
  541: "Newland Archer hendak menikah dengan May Welland ketika Countess Olenska kembali ke New York. Novel Wharton tentang norma kelas atas dan cinta yang terhalang.",
  4517: "Petani Ethan Frome terikat pernikahan tanpa cinta dengan Zeena, lalu kehadiran Mattie mengubah segalanya. Novela tragis di pedesaan Massachusetts bersalju.",
  2413: "Emma Bovary, istri dokter desa, mendambakan kehidupan mewah dan cinta gairah yang ia baca di novel. Pelopor realisme sastra yang mengguncang zamannya.",
  160: "Edna Pontellier mulai menyadari hasrat dan kebebasannya di liburan musim panas di Louisiana. Novel Chopin tentang kebangkitan perempuan.",
  1080: "Swift mengusulkan solusi mengerikan untuk kemiskinan Irlandia dengan nada satir yang serius. Esai pendek yang tajam tentang ketidakadilan sosial.",
  1184: "Edmond Dantès dikhianati, dipenjara tanpa alasan, lalu melarikan diri dan menjadi kaya raya untuk membalas dendam. Petualangan pembalasan paling memuaskan.",
  33: "Hester Prynne dihukum memakai huruf A di dadanya karena perzinahan di kota Puritan Boston. Novel tentang rasa bersalah, penebusan, dan masyarakat yang menghakimi.",
  73: "Henry Fleming, tentara muda Perang Saudara, berhadapan dengan ketakutan dan keberanian di medan perang. Novel perang yang jujur tentang rasa takut.",
  209: "Seorang pengasuh muda diwajibkan mengurus dua anak yatim di rumah tua Bly, lalu melihat sosok-sosok tak dikenal di menara. Novela hantu yang ambigu.",
  1257: "D'Artagnan muda datang ke Paris dan bergabung dengan tiga pengawal raja yang paling mahir: Athos, Porthos, dan Aramis. Petualangan, duel, dan persahabatan.",
  155: "Berlian kuning hilang dari rumah Rachel Verinder pada malam ulang tahunnya. Novel detektif Inggris pertama yang panjang dan rumit.",
  204: "Pastor detektif kecil yang rendah hati memecahkan kejahatan dengan kearifan dan humor. Kumpulan cerita pertama tentang Father Brown.",
  10007: "Laura diserang dan dihisap oleh Carmilla, perempuan misterius yang menjadi tamu di puri ayahnya. Novela vampir yang mendahului Dracula.",
  8492: "Sebuah buku lakon terlarang membawa pembacanya pada kegilaan, dan seorang raja dalam jubah kuning mengintai di baliknya. Cerita-cerita aneh penuh suasana.",
  244: "Kasus pertama Sherlock Holmes dan Dr. Watson: mayat di rumah kosong dengan kata 'RACHE' di dinding. Awal persahabatan detektif paling terkenal.",
  2852: "Anjing hitam raksasa diduga menghantui keluarga Baskerville di moors Devon. Holmes dan Watson mengungkap legenda dan pembunuhan di baliknya.",
  2097: "Harta karun Agra hilang, dan Holmes serta Watson mengejar jaringan pembunuhan di London. Kasus kedua yang mempertemukan mereka dengan Dr. Watson sendiri.",
  16: "Peter Pan, anak yang tak pernah tumbuh dewasa, membawa Wendy dan adik-adiknya ke Neverland untuk bertarung dengan Kapten Hook. Petualangan abadi tentang masa kecil.",
  113: "Mary Lennox yang manja dikirim ke rumah pamannya dan menemukan taman terkunci. Rahasia taman itu mengubah hidupnya dan sepupunya.",
  146: "Sara Crewe yang kaya mendadak jatuh miskin di sekolah asrama, tetapi tetap bermartabat dan berimajinasi. Kisah klasik tentang ketangguhan hati.",
  2591: "Kumpulan dongeng Grimm yang telah membentuk dunia cerita anak: Putih Salju, Cinderella, Hansel dan Gretel, dan banyak lagi dalam versi aslinya yang lebih tajam.",
  1597: "Dongeng-dongeng Hans Christian Andersen dalam terjemahan klasik: Putri Duyung Kecil, Gadis Kecil Penjual Korek Api, dan kisah-kisah pahit-manis lainnya.",
  21: "Tiga ratus fabel Aesop dalam terjemahan George Fyler Townsend: rubah dan anggur, serigala dan anak domba, kura-kura dan kelinci, dengan moral yang ringkas dan tajam.",
  754: "Sejarah dunia dalam cerita yang mengalir dari zaman purba sampai Perang Dunia I: bagaimana manusia berpikir, berperang, dan menciptakan peradaban.",
  289: "Tikus Tanah Ary mendambakan petualangan di tepi Sungai, dan Kodok yang nekat selalu mendapat masalah. Kisah persahabatan yang lembut di pedesaan Inggris.",
  236: "Mowgli si anak hutan dibesarkan oleh serigala dan berguru pada Baloo dan Bagheera, sementara Shere Khan mengincarnya. Kumpulan cerita yang liar dan puitis.",
  271: "Kuda hitam cantik bernama Black Beauty menceritakan perjalanan hidupnya, dari kandang nyaman ke pekerjaan berat di London. Kisah klasik tentang kebaikan pada hewan.",
  12242: "Puisi-puisi pendek Emily Dickinson tentang alam, kematian, cinta, dan keabadian dalam gaya yang khas dan padat.",
  1322: "Kumpulan sajak Walter Whitman yang merayakan tubuh, alam, dan demokrasi Amerika dengan suara bebas yang revolusioner.",
  574: "Sajak-sajak William Blake tentang ketidakbersalahan anak, kepedulian, dan penglihatan kenabian yang tajam terhadap dunia.",
  1934: "Dua kumpulan sajak Blake yang paling terkenal, memadukan kenakalan anak dan kepahitan pengalaman dalam bait-bait yang sederhana dan bergetar.",
  8209: "Kumpulan puisi pertama Keats, berisi soneta, puisi tentang tidur, sendirian, dan kecantikan alam yang menuju kefanaan.",
  16950: "Goblin Market dan sajak-sajak Christina Rossetti: indah, berirama, dan menyimpan tema yang gelap tentang godaan dan pengorbanan.",
  1065: "Burung gagak malam mengunjungi seorang lelaki yang berduka dan hanya bisa berkata 'Tidak pernah lagi'. Puisi naratif paling terkenal Edgar Allan Poe.",
  844: "Dua pria memakai nama Ernest demi lepas dari kewajiban sosial, lalu bertemu dua perempuan yang sama-sama terobsesi nama itu. Komedi cerdas Oscar Wilde.",
  2542: "Nora Helmer hidup nyaman di 'rumah boneka', tetapi kebohongan kecil membawanya pada kesadaran tentang dirinya sendiri. Drama Ibsen tentang emancipasi perempuan.",
  3825: "Profesor Higgins bertaruh melatih gadis penjual bunga Eliza Doolittle menjadi berbicara seperti bangsawan. Komedi Shaw tentang bahasa, kelas, dan identitas.",
  1929: "Rumor, gosip, dan topeng kemunafikan di lingkaran atas London. Komedi klasik Richard Brinsley Sheridan tentang kehormatan yang mudah goyah.",
  383: "Dua pria muda mengunjungi rumah pedesaan dan salah mengira seorang gadis sebagai pelayan. Komedi Olio Goldsmith tentang salah paham yang cerdas dan lucu.",
  790: "Seorang istri curiga suaminya berselingkuh, dan sebuah kipas angin menjadi bukti yang diperdebatkan. Drama Oscar Wilde tentang gosip dan kejujuran.",
  2680: "Catatan harian Kaisar Romawi tentang hidup yang baik: kendali diri, kewajaran, dan menerima takdir. Filsafat Stoa yang masih relevan hari ini.",
  34901: "John Stuart Mill membela kebebasan individu dari tekanan mayoritas dan negara. Salah satu pembelaan klasik paling berpengaruh atas kebebasan berpendapat.",
  4363: "Nietzsche membongkar moralitas budak, kehendak berkuasa, dan prasangka para filsuf dalam aforisme yang tajam. Tantangan bagi setiap pembaca filsafat.",
  59: "Descartes mempertanyakan segala hal untuk menemukan dasar pengetahuan yang pasti: 'saya berpikir, maka saya ada'. Awal filsafat modern.",
  1998: "Zarathustra turun gunung untuk mengajar tentang manusia super, kematian Tuhan, dan kehendak berkuasa. Karya paling puitis dan provokatif Nietzsche.",
  1653: "Empat buku renungan Thomas à Kempis tentang mengikuti Kristus dalam hidup sehari-hari. Klasik spiritual yang dibaca selama berabad-abad.",
  2800: "Terjemahan Al-Qur'an ke bahasa Inggris oleh J. M. Rodwell, disusun menurut kronologi wahyu, dengan catatan yang berharga bagi pembaca sejarah.",
  2388: "Bhagavad Gita dalam terjemahan puitis Edwin Arnold: percakapan Arjuna dan Kresna tentang tugas, pengabdian, dan makna hidup.",
  3296: "Pengakuan St. Agustinus: perjalanan jiwa dari kegelisahan dan dosa menuju pertobatan, ditulis dengan kejujuran yang mengejutkan.",
  35461: "H. G. Wells menceritakan sejarah umat manusia dari bintang-bintang dan bumi purba sampai Perang Dunia I. Pengantar sejarah yang ringkas dan memikat.",
  7142: "Thucydides mencatat Perang Peloponnesos antara Athena dan Sparta, termasuk Pericles dan wabah Athena. Salah satu karya sejarah paling mendasar.",
  2131: "Herodotus menulis tentang Mesir kuno: Sungai Nil, piramida, adat istiadat, dan para firaun. Sejarah sebagai cerita yang memikat.",
  18: "Delapan puluh lima esai Hamilton, Jay, dan Madison yang memperjuangkan Konstitusi Amerika Serikat. Landasan pemikiran tentang konstitusionalisme dan kebebasan.",
  71: "Thoreau menolak membayar pajak yang mendukung perbudakan dan perang, lalu menjelaskan mengapa hati nurani harus mendahului hukum. Esai klasik tentang pembangkangan sipil.",
  205: "Thoreau hidup dua tahun di kabin tepi Danau Walden dan menuliskan renungan tentang alam, kesederhanaan, dan kemandirian. Manifesto hidup sederhana.",
  148: "Autobiografi Benjamin Franklin: dari percetakan di Philadelphia menjadi ilmuwan, diplomat, dan negarawan. Kisah disiplin diri dan keberhasilan yang khas Amerika.",
  23: "Frederick Douglass menceritakan kelahirannya sebagai budak, perjuangannya melek huruf, dan pelariannya menuju kebebasan. Kesaksian yang mengguncang.",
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
  128: "Kisah-kisah malam dari Persia: Aladdin, Ali Baba, dan para penjelajah yang bercerita untuk bertahan hidup. Dongeng Timur Tengah yang memukau.",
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
