/**
 * Song list management and persistent storage using IndexedDB.
 * Every added audio file is stored in the browser along with its filename
 * so it remains available after page reloads (including via file://).
 */
function buatDaftarLagu({ $id, decks, pesan }) {
    const NAMA_DB = 'dj-set-storage';
    const VERSI_DB = 1;
    const NAMA_STORE = 'lagu';

    const lagu = [];
    let dipilih = 0;
    let dbPromise = null;

    function bukaDB() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise(resolve => {
            if (!('indexedDB' in window)) {
                resolve(null);
                return;
            }
            try {
                const req = indexedDB.open(NAMA_DB, VERSI_DB);
                req.onupgradeneeded = e => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains(NAMA_STORE)) {
                        db.createObjectStore(NAMA_STORE, { keyPath: 'id', autoIncrement: true });
                    }
                };
                req.onsuccess = e => resolve(e.target.result);
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
        return dbPromise;
    }

    async function simpanKeDB(file) {
        const db = await bukaDB();
        if (!db) return null;
        return new Promise(resolve => {
            try {
                const tx = db.transaction(NAMA_STORE, 'readwrite');
                const req = tx.objectStore(NAMA_STORE).add({
                    name: file.name,
                    type: file.type || '',
                    size: file.size,
                    blob: file,
                    addedAt: Date.now()
                });
                req.onsuccess = e => resolve(e.target.result);
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
    }

    async function hapusDariDB(id) {
        if (id == null) return;
        const db = await bukaDB();
        if (!db) return;
        return new Promise(resolve => {
            try {
                const tx = db.transaction(NAMA_STORE, 'readwrite');
                tx.objectStore(NAMA_STORE).delete(id);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch {
                resolve();
            }
        });
    }

    async function kosongkanDB() {
        const db = await bukaDB();
        if (!db) return;
        return new Promise(resolve => {
            try {
                const tx = db.transaction(NAMA_STORE, 'readwrite');
                tx.objectStore(NAMA_STORE).clear();
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch {
                resolve();
            }
        });
    }

    async function muatDariDB() {
        const db = await bukaDB();
        if (!db) return [];
        return new Promise(resolve => {
            try {
                const tx = db.transaction(NAMA_STORE, 'readonly');
                const req = tx.objectStore(NAMA_STORE).getAll();
                req.onsuccess = e => resolve(e.target.result || []);
                req.onerror = () => resolve([]);
            } catch {
                resolve([]);
            }
        });
    }

    const halamanLagu = () => document.body.classList.contains('lagu');
    const ukuranMB = b => (b / 1048576).toFixed(1) + ' MB';

    function bukaHalaman(tampil) {
        document.body.classList.toggle('lagu', tampil);
        $id('hintHalaman').style.display = tampil ? 'none' : '';
        gambarDaftar();
    }

    async function tambahLagu(files) {
        const baru = [...files].filter(
            f => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac|opus)$/i.test(f.name)
        );
        if (!baru.length) return pesan('No audio files recognized.');

        const sebelum = lagu.length;
        for (const file of baru) {
            const id = await simpanKeDB(file);
            lagu.push({ id, file, deck: null });
        }
        if (sebelum === 0) dipilih = 0;
        gambarDaftar();
        pesan(`${baru.length} song(s) added and saved.`);
    }

    async function hapusLagu(index) {
        const item = lagu[index];
        if (!item) return;
        lagu.splice(index, 1);
        gambarDaftar();
        pesan(`"${item.file.name}" removed from list.`);
        await hapusDariDB(item.id);
    }

    async function hapusSemuaLagu() {
        if (!lagu.length) return;
        if (!confirm('Remove all saved songs from the list?')) return;
        lagu.length = 0;
        dipilih = 0;
        gambarDaftar();
        pesan('All saved songs removed.');
        await kosongkanDB();
    }

    function kirimKeDeck(i, idx) {
        const item = lagu[i], deck = decks[idx];
        if (!item || !deck) return;
        lagu.forEach(l => { if (l.deck === deck.nama) l.deck = null; });
        item.deck = deck.nama;
        deck.muat(item.file).then(() => gambarDaftar());
        gambarDaftar();
        pesan(`"${item.file.name}" sent to Deck ${deck.nama}.`);
    }

    function gambarDaftar() {
        const w = $id('daftar');
        dipilih = Math.max(0, Math.min(dipilih, lagu.length - 1));
        const namaDeck = d => d.buffer ? d.el.querySelector('.judul').textContent.replace(/^DECK . - /, '') : '(empty)';
        $id('stA').textContent = 'DECK A: ' + namaDeck(decks[0]);
        $id('stB').textContent = 'DECK B: ' + namaDeck(decks[1]);

        const btnHapusSemua = $id('hapusSemua');
        if (btnHapusSemua) btnHapusSemua.disabled = !lagu.length;

        if (!lagu.length) {
            w.innerHTML = '<p class="kosong">No songs yet. Click "Add Songs" or drag audio files onto this page.</p>';
            return;
        }

        w.innerHTML = '';
        lagu.forEach((l, i) => {
            const r = document.createElement('div');
            r.className = 'lagu' + (l.deck ? ' dimuat-' + l.deck.toLowerCase() : '') + (i === dipilih ? ' dipilih' : '');
            r.onclick = e => {
                if (e.target.tagName !== 'BUTTON') {
                    dipilih = i;
                    gambarDaftar();
                }
            };
            r.innerHTML = `<span class="no">${i + 1}</span><span class="nama"></span><span class="ukuran">${ukuranMB(l.file.size)}</span>
      <button class="kirim a">→ DECK A</button><button class="kirim b">→ DECK B</button><button class="buang" title="Remove from list">✕</button>`;
            r.querySelector('.nama').textContent = l.file.name + (l.deck ? `  (Deck ${l.deck})` : '');
            r.querySelector('.kirim.a').onclick = () => kirimKeDeck(i, 0);
            r.querySelector('.kirim.b').onclick = () => kirimKeDeck(i, 1);
            r.querySelector('.buang').onclick = () => hapusLagu(i);
            w.appendChild(r);
            if (i === dipilih && halamanLagu()) r.scrollIntoView({ block: 'nearest' });
        });
    }

    function geserPilihan(delta) {
        if (!lagu.length) return;
        dipilih = Math.max(0, Math.min(lagu.length - 1, dipilih + delta));
        gambarDaftar();
    }

    // Wire file input, Clear All button, and drag & drop
    $id('tambah').onchange = e => {
        tambahLagu(e.target.files);
        e.target.value = '';
    };
    if ($id('hapusSemua')) {
        $id('hapusSemua').onclick = hapusSemuaLagu;
    }
    addEventListener('dragover', e => {
        e.preventDefault();
        document.body.classList.add('seret');
    });
    addEventListener('dragleave', e => {
        if (!e.relatedTarget) document.body.classList.remove('seret');
    });
    addEventListener('drop', e => {
        e.preventDefault();
        document.body.classList.remove('seret');
        tambahLagu(e.dataTransfer.files);
    });

    // Load saved song collection on startup
    (async () => {
        const tersimpan = await muatDariDB();
        tersimpan.forEach(rec => {
            if (!rec || !rec.blob) return;
            const file = new File([rec.blob], rec.name || 'audio', {
                type: rec.type || rec.blob.type || '',
                lastModified: rec.addedAt || Date.now()
            });
            lagu.push({ id: rec.id, file, deck: null });
        });
        if (lagu.length) {
            dipilih = 0;
            gambarDaftar();
        }
    })();

    return {
        halamanLagu,
        bukaHalaman,
        geserPilihan,
        kirimDipilih: idx => { if (lagu.length) kirimKeDeck(dipilih, idx); },
        hapusDipilih: () => { if (lagu.length) hapusLagu(dipilih); },
        gambarDaftar
    };
}
