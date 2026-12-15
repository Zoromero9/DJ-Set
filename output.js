/**
 * Simultaneous dual audio output manager (e.g., Laptop Speaker + Bluetooth Speaker)
 * using Web Audio MediaStreamAudioDestinationNode and HTMLAudioElement.setSinkId().
 *
 * Browser note: output device selection (enumerateDevices & setSinkId)
 * requires a secure context (http://localhost or https://) in modern browsers.
 */
function buatDualOutput({ $id, pesan, getAudio, onStatusUbah }) {
    let aktif = false;
    let siap = false;
    let dest1, dest2, delay1, out1Master, out1Cue, out2Master;
    let audio1, audio2;

    const elBtn = $id('dualBtn');
    const elScan = $id('scanOut');
    const elMode = $id('dualMode');
    const elOut1 = $id('out1');
    const elOut2 = $id('out2');
    const elDelay = $id('outDelay');
    const elDelayVal = $id('delayVal');
    const elStatus = $id('dualStatus');

    const setStatus = teks => {
        if (elStatus) elStatus.textContent = teks;
    };

    const dukunganBrowser = () => {
        if (!('setSinkId' in HTMLMediaElement.prototype)) {
            return 'This browser does not support setSinkId for 2 separate audio outputs (use the latest Chrome or Edge).';
        }
        if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
            return 'Device selection is blocked on file://. Open via http://localhost (e.g. python -m http.server 8000).';
        }
        return null;
    };

    function pastikanNode() {
        if (siap) return true;
        getAudio().siapkanMesin();
        const engine = getAudio();
        if (!engine.ctx || !engine.masterGain || !engine.hpGain) return false;

        const c = engine.ctx;
        dest1 = c.createMediaStreamDestination();
        dest2 = c.createMediaStreamDestination();
        delay1 = c.createDelay(1);
        out1Master = c.createGain();
        out1Cue = c.createGain();
        out2Master = c.createGain();

        engine.masterGain.connect(out1Master).connect(delay1).connect(dest1);
        engine.hpGain.connect(out1Cue).connect(dest1);
        engine.masterGain.connect(out2Master).connect(dest2);

        audio1 = new Audio();
        audio2 = new Audio();
        audio1.srcObject = dest1.stream;
        audio2.srcObject = dest2.stream;
        siap = true;
        return true;
    }

    function perbaruiRouting() {
        if (!siap) return;
        const mirror = elMode.value === 'mirror';
        if (!aktif) {
            out1Master.gain.value = 0;
            out1Cue.gain.value = 0;
            out2Master.gain.value = 0;
            delay1.delayTime.value = 0;
            return;
        }
        out1Master.gain.value = mirror ? 1 : 0;
        out1Cue.gain.value = mirror ? 0 : 1;
        out2Master.gain.value = 1;
        delay1.delayTime.value = mirror ? ((+elDelay.value || 0) / 1000) : 0;
    }

    async function muatPerangkat(mintaIzin = false) {
        const err = dukunganBrowser();
        if (err) {
            elOut1.innerHTML = '<option value="default">Default Browser</option>';
            elOut2.innerHTML = '<option value="default">Default Browser</option>';
            setStatus(err);
            return [];
        }

        if (mintaIzin) {
            try {
                const s = await navigator.mediaDevices.getUserMedia({ audio: true });
                s.getTracks().forEach(t => t.stop());
            } catch {
                // Continue enumerateDevices even if mic permission is denied or no mic exists
            }
        }

        let devices = [];
        try {
            devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput');
        } catch {
            devices = [];
        }

        // Preserve previous selections if still present
        const prev1 = elOut1.value;
        const prev2 = elOut2.value;
        elOut1.innerHTML = '';
        elOut2.innerHTML = '';

        if (!devices.length) {
            elOut1.add(new Option('Default Output', 'default'));
            elOut2.add(new Option('Default Output', 'default'));
            setStatus('No output devices detected. Click Scan to reload.');
            return [];
        }

        devices.forEach((d, idx) => {
            const label = d.label || `Output Device ${idx + 1} (${d.deviceId.slice(0, 6)})`;
            elOut1.add(new Option(label, d.deviceId));
            elOut2.add(new Option(label, d.deviceId));
        });

        const punyaId = id => devices.some(d => d.deviceId === id);
        const spesifik = devices.filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications');
        const cari = pola => spesifik.find(d => pola.test(d.label || ''));

        if (prev1 && punyaId(prev1)) {
            elOut1.value = prev1;
        } else {
            const laptop = cari(/speaker|realtek|internal|built-in|laptop|high definition/i) || spesifik[0] || devices[0];
            if (laptop) elOut1.value = laptop.deviceId;
        }

        if (prev2 && punyaId(prev2)) {
            elOut2.value = prev2;
        } else {
            const bt = cari(/bluetooth|wireless|buds|airpods|hands-free|headset|jbl|sony|bose/i)
                || spesifik.find(d => d.deviceId !== elOut1.value)
                || devices.find(d => d.deviceId !== elOut1.value)
                || devices[0];
            if (bt) elOut2.value = bt.deviceId;
        }

        const tanpaLabel = devices.every(d => !d.label);
        if (tanpaLabel) {
            setStatus('Device names are hidden by the browser. Click "↻ Scan" & allow audio access to show Laptop/Bluetooth names.');
        } else if (devices.length < 2) {
            setStatus('Only 1 device detected. Connect your Bluetooth speaker then click "↻ Scan".');
        } else {
            setStatus(`${devices.length} outputs detected. Select Laptop Speaker (Output 1) & Bluetooth (Output 2).`);
        }

        return devices;
    }

    async function terapkanOutput(audio, deviceId, nomor) {
        if (!audio) return true;
        try {
            if (deviceId && typeof audio.setSinkId === 'function') {
                await audio.setSinkId(deviceId);
            }
            if (aktif && audio.paused) {
                await audio.play();
            }
            return true;
        } catch (err) {
            console.error(`Failed to set Output ${nomor}:`, err);
            setStatus(`Failed to route Output ${nomor}: ${err.message || err.name}`);
            return false;
        }
    }

    async function aturAktif(nyala) {
        if (nyala) {
            const err = dukunganBrowser();
            if (err) {
                setStatus(err);
                pesan(err);
                return;
            }
            if (!pastikanNode()) return;
            if (!elOut1.options.length || !elOut2.options.length) {
                await muatPerangkat(false);
            }
            aktif = true;
            perbaruiRouting();
            onStatusUbah();

            const ok1 = await terapkanOutput(audio1, elOut1.value, 1);
            const ok2 = await terapkanOutput(audio2, elOut2.value, 2);

            if (!ok1 && !ok2) {
                aktif = false;
                perbaruiRouting();
                onStatusUbah();
            } else if (elOut1.value === elOut2.value) {
                pesan('Dual Output is active, but Output 1 and Output 2 still use the same device.');
            } else {
                pesan('Dual Output (Laptop + Bluetooth) is active.');
            }
        } else {
            aktif = false;
            perbaruiRouting();
            if (audio1) audio1.pause();
            if (audio2) audio2.pause();
            onStatusUbah();
            pesan('Dual Output turned off (back to standard output).');
        }

        elBtn.textContent = `DUAL OUTPUT (LAPTOP + BT): ${aktif ? 'ON' : 'OFF'}`;
        elBtn.classList.toggle('aktif', aktif);
    }

    elBtn.onclick = async () => {
        elBtn.blur();
        await aturAktif(!aktif);
    };

    elScan.onclick = async () => {
        elScan.blur();
        await muatPerangkat(true);
        if (aktif) {
            await terapkanOutput(audio1, elOut1.value, 1);
            await terapkanOutput(audio2, elOut2.value, 2);
        }
        pesan('Output device list updated.');
    };

    elMode.onchange = () => {
        elMode.blur();
        perbaruiRouting();
        elDelay.disabled = elMode.value !== 'mirror';
        if (aktif) {
            pesan(elMode.value === 'mirror'
                ? 'Mode: Master audio sent to Output 1 & Output 2.'
                : 'DJ Split Mode: Output 1 = Cue, Output 2 = Master.');
        }
    };

    elOut1.onchange = async () => {
        elOut1.blur();
        if (aktif) await terapkanOutput(audio1, elOut1.value, 1);
    };

    elOut2.onchange = async () => {
        elOut2.blur();
        if (aktif) await terapkanOutput(audio2, elOut2.value, 2);
    };

    elDelay.oninput = () => {
        elDelayVal.textContent = elDelay.value;
        perbaruiRouting();
    };

    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
        navigator.mediaDevices.addEventListener('devicechange', () => muatPerangkat(false));
    }

    muatPerangkat(false);

    return {
        aktif: () => aktif,
        matikan: () => (aktif ? aturAktif(false) : Promise.resolve())
    };
}
