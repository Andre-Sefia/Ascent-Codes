let home = document.getElementById('home');
let tapToEnter = document.getElementById('tapToEnter');
let loadingStage1 = document.getElementById('loadingStage1');
let loadingStage2 = document.getElementById('loadingStage2');
let chapterWrap = document.getElementById('chapterWrap');
let chapterImage = document.getElementById('chapterImage');

const music = document.getElementById("bg-music");
music.volume = 0.5;

const FADE_MS = 1500;    // loading screen / home crossfade
const CLOSE_MS = 900;    // Chapter IV "closes into itself" (keep in sync with .chapterWrap.closing in the CSS)
const ASCEND_MS = 5000;  // how long the "Ascending" loader shows

/* =========================================
   FLICKER SEQUENCE: [state (1 = lit, 0 = dark), duration in ms]
   Edit this list to change the rhythm of the flicker.
   ========================================= */
const FLICKER = [
    [0, 350], [1, 70], [0, 110], [1, 50], [0, 260], [1, 160],
    [0, 70],  [1, 90], [0, 180], [1, 700], [0, 60],  [1, 1100]
];

/* =========================================
   SPARKING LIGHT BULB (synthesised with Web Audio, no file needed)
   - electric hum with a 100Hz flutter
   - random fizz while lit
   - tiny spark pops on every flicker
   ========================================= */
const BUZZ_VOLUME = 0.35; // master volume for the whole effect (0 = silent, 1 = loud)

let audioCtx = null, humGain = null, fizzGain = null, popGain = null;

function initBuzz() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
        audioCtx = new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume();

        const master = audioCtx.createGain();
        master.gain.value = BUZZ_VOLUME;
        master.connect(audioCtx.destination);

        // Shared white noise
        const noiseBuffer = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        const noise = audioCtx.createBufferSource();
        noise.buffer = noiseBuffer;
        noise.loop = true;
        noise.start();

        // 1) Electric hum: buzzy square/saw tones, flutter-modulated at 100Hz, thin and bright
        const carrier = audioCtx.createGain();
        carrier.gain.value = 0.6;
        const lfo = audioCtx.createOscillator();
        lfo.frequency.value = 100;
        const lfoDepth = audioCtx.createGain();
        lfoDepth.gain.value = 0.4;
        lfo.connect(lfoDepth);
        lfoDepth.connect(carrier.gain);
        lfo.start();

        [[120, 'square'], [121.7, 'square'], [240, 'sawtooth']].forEach(([freq, type]) => {
            const osc = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            osc.type = type;
            osc.frequency.value = freq;
            g.gain.value = 0.35;
            osc.connect(g);
            g.connect(carrier);
            osc.start();
        });

        const humHigh = audioCtx.createBiquadFilter();
        humHigh.type = 'highpass';
        humHigh.frequency.value = 250;
        const humBand = audioCtx.createBiquadFilter();
        humBand.type = 'bandpass';
        humBand.frequency.value = 1500;
        humBand.Q.value = 0.7;
        humGain = audioCtx.createGain();
        humGain.gain.value = 0;
        carrier.connect(humHigh);
        humHigh.connect(humBand);
        humBand.connect(humGain);
        humGain.connect(master);

        // 2) Fizz: airy high crackle
        const fizzBand = audioCtx.createBiquadFilter();
        fizzBand.type = 'bandpass';
        fizzBand.frequency.value = 5500;
        fizzBand.Q.value = 0.9;
        fizzGain = audioCtx.createGain();
        fizzGain.gain.value = 0;
        noise.connect(fizzBand);
        fizzBand.connect(fizzGain);
        fizzGain.connect(master);

        // 3) Spark pops
        const popBand = audioCtx.createBiquadFilter();
        popBand.type = 'bandpass';
        popBand.frequency.value = 3200;
        popBand.Q.value = 0.6;
        popGain = audioCtx.createGain();
        popGain.gain.value = 0;
        noise.connect(popBand);
        popBand.connect(popGain);
        popGain.connect(master);
    } catch (e) {
        console.error('Buzz audio failed:', e);
        audioCtx = null;
    }
}

function buzz(on, durationMs) {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;

    // Hum follows the light
    humGain.gain.cancelScheduledValues(t);
    humGain.gain.setTargetAtTime(on ? 0.12 : 0, t, 0.005);

    // Fizz: randomly flickering while lit
    fizzGain.gain.cancelScheduledValues(t);
    fizzGain.gain.setValueAtTime(0, t);
    if (on) {
        const secs = durationMs / 1000;
        for (let s = 0; s < secs; s += 0.012) {
            fizzGain.gain.setValueAtTime(Math.random() * 0.05, t + s);
        }
        fizzGain.gain.setValueAtTime(0, t + secs);
    }

    // A few quick spark pops on every flicker
    const pops = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < pops; i++) {
        const p = t + i * 0.012 + Math.random() * 0.006;
        popGain.gain.setValueAtTime(0, p);
        popGain.gain.linearRampToValueAtTime(0.25 * (0.5 + Math.random() * 0.5), p + 0.001);
        popGain.gain.exponentialRampToValueAtTime(0.0001, p + 0.01);
    }
}

function stopBuzz() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    humGain.gain.cancelScheduledValues(t);
    humGain.gain.setTargetAtTime(0, t, 0.05);
    fizzGain.gain.cancelScheduledValues(t);
    fizzGain.gain.setValueAtTime(0, t);
    setTimeout(() => { if (audioCtx) { audioCtx.close(); audioCtx = null; } }, 500);
}

/* =========================================
   SEQUENCE: tap -> flickering Chapter IV -> close -> Ascending loader -> home
   ========================================= */
tapToEnter.addEventListener('click', () => {
    tapToEnter.style.display = 'none';
    loadingStage1.style.display = 'flex';
    loadingStage1.style.opacity = '1';

    music.muted = true;
    music.play().catch(() => {});

    initBuzz(); // must start inside the tap (browser audio rule)
    runFlicker(closeChapter);
});

function runFlicker(onDone) {
    let i = 0;
    function step() {
        if (i >= FLICKER.length) { onDone(); return; }
        const [state, duration] = FLICKER[i++];
        chapterImage.style.opacity = state ? '1' : '0';
        buzz(state === 1, duration);
        setTimeout(step, duration);
    }
    step();
}

function closeChapter() {
    stopBuzz();
    chapterWrap.classList.add('closing');
    setTimeout(showAscending, CLOSE_MS);
}

function showAscending() {
    loadingStage1.style.display = 'none';

    loadingStage2.style.display = 'flex';
    loadingStage2.style.opacity = '0';
    void loadingStage2.offsetWidth;
    loadingStage2.style.opacity = '1';

    setTimeout(revealHome, ASCEND_MS);
}

function revealHome() {
    // Smoothly fade out the loading screen
    loadingStage2.style.opacity = '0';

    // Prepare the home page (make it block, but keep opacity 0)
    home.style.display = 'block';
    void home.offsetWidth; // Force reflow

    // Wait for the loading screen to mostly fade out, then fade in the home page
    setTimeout(() => {
        loadingStage2.style.display = 'none';

        // Fade in the home page smoothly
        home.classList.add('fade-in');

        // Unmute music
        music.muted = false;
        music.play().catch((e) => console.error('Play failed:', e));

        // Initialize scroll animations
        initScrollAnimations();

    }, FADE_MS - 200); // Slight overlap for a crossfade feel
}

/* =========================================
   SCROLL ANIMATIONS (Fade Up)
   ========================================= */
function initScrollAnimations() {
    const fadeElements = document.querySelectorAll('.fade-up');
    
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
                observer.unobserve(entry.target); 
            }
        });
    }, {
        root: null,
        rootMargin: "0px 0px -50px 0px", 
        threshold: 0.1
    });

    fadeElements.forEach(el => observer.observe(el));
}

/* =========================================
   MOBILE CENTERING LOGIC FOR COLORS
   ========================================= */
const isMobile = window.matchMedia("(max-width: 600px)").matches;

if (isMobile) {
    const ticketsSection = document.getElementById('ticketsSection');
    const identityCards = document.querySelectorAll('.identity');
    
    const centerObserverOptions = {
        root: null,
        rootMargin: "-40% 0px -40% 0px", 
        threshold: 0
    };

    const centerObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const activeClass = Array.from(entry.target.classList).find(c => 
                    !['identity', 'flipped', 'fade-up', 'visible'].includes(c)
                );
                if (activeClass) {
                    ticketsSection.setAttribute('data-active-id', activeClass);
                }
            } else {
                const activeClass = Array.from(entry.target.classList).find(c => 
                    !['identity', 'flipped', 'fade-up', 'visible'].includes(c)
                );
                if (ticketsSection.getAttribute('data-active-id') === activeClass) {
                    ticketsSection.removeAttribute('data-active-id');
                }
            }
        });
    }, centerObserverOptions);

    identityCards.forEach(card => {
        centerObserver.observe(card);
    });
}