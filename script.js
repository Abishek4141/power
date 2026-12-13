/* ==========================================================================
   POWER HOUSE — Interactive Logic, Fitness Calculators & BENZ AI Engine
   Pure Vanilla JavaScript (ES6+)
   ========================================================================== */

(() => {
  'use strict';

  /* --------------------------------------------------------------------------
     0. REUSABLE DOM & VALIDATION HELPERS
     -------------------------------------------------------------------------- */
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim());
  }

  function isValidPhone(phone) {
    const digits = String(phone).replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function formatTimeNow() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  /* --------------------------------------------------------------------------
     1. PRELOADER & YEAR
     -------------------------------------------------------------------------- */
  function initPreloader() {
    const preloader = $('#preloader');
    const yearEl = $('#current-year');
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    if (!preloader) return;
    const hideLoader = () => preloader.classList.add('hidden');
    window.addEventListener('load', () => setTimeout(hideLoader, 350));
    setTimeout(hideLoader, 2200);
  }

  /* --------------------------------------------------------------------------
     2. IMAGE RESILIENCE FALLBACK
     -------------------------------------------------------------------------- */
  function initImageFallbacks() {
    const fallbackSvg =
      'data:image/svg+xml;charset=UTF-8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
          <defs>
            <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0%" stop-color="#191922"/>
              <stop offset="100%" stop-color="#2b090e"/>
            </linearGradient>
          </defs>
          <rect width="800" height="500" fill="url(#g)"/>
          <text x="50%" y="50%" fill="#e50914" font-family="Arial, sans-serif" font-weight="bold" font-size="30" text-anchor="middle" dominant-baseline="middle">POWER HOUSE FITNESS</text>
        </svg>`
      );

    $$('img').forEach((img) => {
      img.addEventListener('error', () => {
        if (img.dataset.fallbackApplied) return;
        img.dataset.fallbackApplied = 'true';
        img.src = fallbackSvg;
      });
    });
  }

  /* --------------------------------------------------------------------------
     3. STICKY NAVIGATION, MOBILE MENU, ACTIVE HIGHLIGHT & BACK-TO-TOP
     -------------------------------------------------------------------------- */
  function initNavigation() {
    const header = $('#header');
    const mobileToggle = $('#mobile-menu-toggle');
    const mobileDrawer = $('#mobile-drawer');
    const backToTop = $('#back-to-top');
    const navLinks = $$('.nav-link');
    const sections = $$('main section[id]');

    function setMobileOpen(open) {
      if (!mobileToggle || !mobileDrawer) return;
      mobileToggle.classList.toggle('open', open);
      mobileDrawer.classList.toggle('open', open);
      mobileToggle.setAttribute('aria-expanded', String(open));
      mobileDrawer.setAttribute('aria-hidden', String(!open));
    }

    if (mobileToggle) {
      mobileToggle.addEventListener('click', () => {
        const isOpen = mobileDrawer.classList.contains('open');
        setMobileOpen(!isOpen);
      });
    }

    $$('.mobile-nav-link').forEach((link) => {
      link.addEventListener('click', () => setMobileOpen(false));
    });

    function onScroll() {
      const y = window.scrollY;
      if (header) header.classList.toggle('scrolled', y > 30);
      if (backToTop) backToTop.classList.toggle('visible', y > 520);

      let currentId = 'home';
      const offset = 130;
      sections.forEach((sec) => {
        if (y >= sec.offsetTop - offset) {
          currentId = sec.id;
        }
      });

      navLinks.forEach((link) => {
        const href = link.getAttribute('href');
        link.classList.toggle('active', href === `#${currentId}`);
      });
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (backToTop) {
      backToTop.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
  }

  /* --------------------------------------------------------------------------
     4. SCROLL REVEAL & ANIMATED COUNTERS
     -------------------------------------------------------------------------- */
  function initAnimations() {
    const reveals = $$('.reveal');
    const counters = $$('.counter');

    if ('IntersectionObserver' in window) {
      const revealObserver = new IntersectionObserver(
        (entries, obs) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('visible');
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12 }
      );
      reveals.forEach((el) => revealObserver.observe(el));

      const counterObserver = new IntersectionObserver(
        (entries, obs) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              animateCounter(entry.target);
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.4 }
      );
      counters.forEach((el) => counterObserver.observe(el));
    } else {
      reveals.forEach((el) => el.classList.add('visible'));
      counters.forEach((el) => {
        el.textContent = Number(el.dataset.target || 0).toLocaleString();
      });
    }
  }

  function animateCounter(el) {
    const target = parseInt(el.dataset.target, 10) || 0;
    const duration = 1500;
    const startTime = performance.now();

    function step(now) {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.floor(eased * target);
      el.textContent = current.toLocaleString();
      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = target.toLocaleString();
      }
    }
    requestAnimationFrame(step);
  }

  /* --------------------------------------------------------------------------
     5. FITNESS PROGRAMS: FILTERING & DETAIL MODAL
     -------------------------------------------------------------------------- */
  const PROGRAMS_DATA = {
    'weight-training': {
      title: 'Weight Training',
      badge: 'Strength Foundation',
      img: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?auto=format&fit=crop&w=900&q=80',
      summary: 'Master free weights, barbells, dumbbells, and guided machines to build resilient muscle, posture, and bone density.',
      highlights: [
        '45–60 minute structured push/pull or full-body sessions',
        'Progressive weight tracking for steady weekly improvement',
        'Safe machine & dumbbell technique coached on the floor'
      ]
    },
    'strength-training': {
      title: 'Strength Training',
      badge: 'Max Force & Power',
      img: 'https://images.unsplash.com/photo-1526506118085-60ce8714f8c5?auto=format&fit=crop&w=900&q=80',
      summary: 'Barbell-focused compound training centered on squat, bench press, deadlift, and overhead press mechanics.',
      highlights: [
        'Calibrated racks, lifting platforms & safety spotter arms',
        'Low-rep strength blocks paired with accessory stability work',
        'Ideal for athletes wanting measurable 1RM & strength milestones'
      ]
    },
    'bodybuilding': {
      title: 'Bodybuilding',
      badge: 'Hypertrophy & Symmetry',
      img: 'https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?auto=format&fit=crop&w=900&q=80',
      summary: 'Targeted muscle-group splits emphasizing time under tension, mind-muscle connection, and balanced physique proportions.',
      highlights: [
        'Upper/Lower, Push-Pull-Legs & targeted specialization splits',
        'Isolation cable towers, plate-loaded machines & heavy dumbbells',
        'Macro & protein timing aligned via Nutrition Hub or BENZ AI'
      ]
    },
    'cardio-training': {
      title: 'Cardio Training',
      badge: 'Heart & Endurance',
      img: 'https://images.unsplash.com/photo-1538805060514-97d9cc17730c?auto=format&fit=crop&w=900&q=80',
      summary: 'Structured aerobic and anaerobic conditioning across curved treadmills, rowers, bikes, and stair climbers.',
      highlights: [
        'Zone 2 steady-state fat-oxidation and VO2 max intervals',
        'Low-impact equipment options for joint-friendly stamina',
        'Real-time heart rate & caloric expenditure consoles'
      ]
    },
    'hiit': {
      title: 'HIIT (High-Intensity Interval Training)',
      badge: 'Metabolic Burn',
      img: 'https://images.unsplash.com/photo-1599058917212-d750089bc07e?auto=format&fit=crop&w=900&q=80',
      summary: 'Fast-paced work-to-rest intervals designed to elevate metabolism, burn fat rapidly, and boost athletic conditioning.',
      highlights: [
        '35–45 minute coached group circuits with energetic music',
        'Combines sprints, kettlebells, battle ropes & bodyweight drills',
        'Modified impact options available for every fitness tier'
      ]
    },
    'crossfit': {
      title: 'CrossFit',
      badge: 'Functional Conditioning',
      img: 'https://images.unsplash.com/photo-1517963879433-6ad2b056d712?auto=format&fit=crop&w=900&q=80',
      summary: 'High-energy Workouts of the Day (WODs) combining Olympic lifts, gymnastics rigs, sleds, and endurance.',
      highlights: [
        'Coach-led warm-up, skill block, and timed WOD challenge',
        'Every movement is scalable for beginners or Rx athletes',
        'Supportive team community pushing accountability'
      ]
    },
    'yoga': {
      title: 'Yoga',
      badge: 'Mobility & Mind',
      img: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?auto=format&fit=crop&w=900&q=80',
      summary: 'Athletic vinyasa flows and deep stretching crafted to unlock tight hips, shoulders, spine mobility, and recovery.',
      highlights: [
        'Enhances squat depth, posture, and injury resilience',
        'Controlled breathwork to lower stress and cortisol',
        'Serene acoustic studio with mats and blocks provided'
      ]
    },
    'zumba': {
      title: 'Zumba',
      badge: 'Dance Cardio',
      img: 'https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=900&q=80',
      summary: 'Upbeat, rhythm-driven group dance workouts that make burning 400–600 calories feel effortless and fun.',
      highlights: [
        'No dance background required — easy-to-follow steps',
        'Boosts coordination, cardiovascular endurance & mood',
        'Scheduled multiple evenings and weekends'
      ]
    },
    'personal-training': {
      title: 'Personal Training',
      badge: '1-on-1 Coaching',
      img: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=900&q=80',
      summary: 'Dedicated private coaching customized to your anatomy, schedule, injury history, and transformation deadline.',
      highlights: [
        'Custom periodized workout & weekly check-in structure',
        'Real-time biomechanical cueing and plateau breakthroughs',
        'Private turf bay & progress tracking'
      ]
    },
    'functional-training': {
      title: 'Functional Training',
      badge: 'Real-World Power',
      img: 'https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&w=900&q=80',
      summary: 'Train movement patterns — push, pull, hinge, carry, and rotate — using kettlebells, TRX, sleds, and medicine balls.',
      highlights: [
        'Builds core stability, balance, and rotational athletic power',
        'Prevents everyday stiffness and sports injuries',
        'Dynamic turf lane & multi-station functional rig'
      ]
    },
    'weight-loss': {
      title: 'Weight Loss',
      badge: '8–12 Week Transformation',
      img: 'https://images.unsplash.com/photo-1518310383802-640c2de311b2?auto=format&fit=crop&w=900&q=80',
      summary: 'Comprehensive fat-loss program uniting resistance circuits, daily step goals, and sustainable nutrition habits.',
      highlights: [
        'Preserves lean muscle while targeting stubborn body fat',
        'Calorie & hydration targets via built-in calculators',
        'Weekly coach & BENZ AI habit support'
      ]
    },
    'muscle-building': {
      title: 'Muscle Building',
      badge: 'Lean Mass Blueprint',
      img: 'https://images.unsplash.com/photo-1532384748853-8f54a8f476e2?auto=format&fit=crop&w=900&q=80',
      summary: 'Structured hypertrophy phases paired with progressive overload and high-protein meal strategies.',
      highlights: [
        '4-day or 5-day training splits tailored to recovery capacity',
        'Guided surplus & protein distribution recommendations',
        'Ideal for hardgainers and intermediate lifters'
      ]
    },
    'beginner-training': {
      title: 'Beginner Training',
      badge: 'Confidence Builder',
      img: 'https://images.unsplash.com/photo-1574680096145-d05b474e2155?auto=format&fit=crop&w=900&q=80',
      summary: 'Zero-intimidation onboarding track teaching machine setup, free-weight basics, warm-ups, and gym etiquette.',
      highlights: [
        '3-day full-body foundation plan easy to sustain',
        'Step-by-step guidance from certified floor coaches',
        'BENZ AI answers beginner form & split questions anytime'
      ]
    },
    'advanced-training': {
      title: 'Advanced Training',
      badge: 'Elite Peaking',
      img: 'https://images.unsplash.com/photo-1549060279-7e168fcee0c2?auto=format&fit=crop&w=900&q=80',
      summary: 'High-volume, intensity-calibrated programming with periodized blocks, tempo lifts, and athletic conditioning.',
      highlights: [
        'Designed for seasoned lifters chasing PRs & peak physique',
        'Includes deload planning & recovery mobility integration',
        'Access to competition racks and specialized bars'
      ]
    }
  };

  function initPrograms() {
    const filterButtons = $$('.filter-btn');
    const cards = $$('.program-card');

    filterButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        filterButtons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const filter = btn.dataset.filter;

        cards.forEach((card) => {
          const match = filter === 'all' || card.dataset.category === filter;
          card.classList.toggle('hidden-card', !match);
        });
      });
    });

    const modal = $('#program-modal');
    const modalContent = $('#program-modal-content');

    $$('.learn-more-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.programId;
        const data = PROGRAMS_DATA[id];
        if (!data || !modal || !modalContent) return;

        modalContent.innerHTML = `
          <img class="modal-program-img" src="${data.img}" alt="${escapeHtml(data.title)}" />
          <span class="program-badge" style="position:static;display:inline-block;margin-bottom:10px;">${escapeHtml(data.badge)}</span>
          <h2 id="modal-program-title" class="section-title" style="font-size:2.1rem;margin-bottom:8px;">${escapeHtml(data.title)}</h2>
          <p style="color:var(--text-muted);margin-bottom:12px;">${escapeHtml(data.summary)}</p>
          <ul class="modal-program-highlights">
            ${data.highlights.map((item) => `<li><strong style="color:var(--red-bright);">&#10003;</strong> ${escapeHtml(item)}</li>`).join('')}
          </ul>
          <div class="modal-actions">
            <button type="button" class="btn btn-primary modal-book-trial" data-prog="${escapeHtml(data.title)}">Book Free Trial</button>
            <button type="button" class="btn btn-outline modal-ask-benz" data-prog="${escapeHtml(data.title)}">Ask BENZ About ${escapeHtml(data.title)}</button>
          </div>
        `;

        openModal(modal);

        const trialBtn = $('.modal-book-trial', modalContent);
        const benzBtn = $('.modal-ask-benz', modalContent);

        if (trialBtn) {
          trialBtn.addEventListener('click', () => {
            closeAllModals();
            activateBookingTab('trial');
            scrollToSection('#contact');
          });
        }
        if (benzBtn) {
          benzBtn.addEventListener('click', () => {
            closeAllModals();
            window.BenzAssistant?.openAndAsk(`Tell me more about the ${data.title} program and how to start.`);
          });
        }
      });
    });
  }

  /* --------------------------------------------------------------------------
     6. TRAINERS, MEMBERSHIP & MODALS
     -------------------------------------------------------------------------- */
  function openModal(modalEl) {
    if (!modalEl) return;
    modalEl.classList.add('open');
    modalEl.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeAllModals() {
    $$('.modal.open').forEach((m) => {
      m.classList.remove('open');
      m.setAttribute('aria-hidden', 'true');
    });
    document.body.style.overflow = '';
  }

  function initModalsAndGallery() {
    $$('[data-close-modal="true"]').forEach((el) => {
      el.addEventListener('click', closeAllModals);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllModals();
    });

    const galleryModal = $('#gallery-modal');
    const galleryImg = $('#gallery-modal-img');
    const galleryTitle = $('#gallery-modal-title');
    const galleryDesc = $('#gallery-modal-desc');

    $$('.facility-card').forEach((card) => {
      card.addEventListener('click', () => {
        const img = $('img', card);
        if (!galleryModal || !img) return;
        galleryImg.src = img.src;
        galleryImg.alt = img.alt;
        galleryTitle.textContent = card.dataset.title || '';
        galleryDesc.textContent = card.dataset.desc || '';
        openModal(galleryModal);
      });
    });
  }

  function scrollToSection(hash) {
    const target = $(hash);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  }

  function activateBookingTab(formKey) {
    const tabBtn = $(`.booking-tab[data-form="${formKey}"]`);
    if (tabBtn) tabBtn.click();
  }

  function initTrainersAndMembership() {
    // Trainer booking shortcut
    $$('.book-trainer-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const trainerName = btn.dataset.trainer;
        activateBookingTab('trainer');
        const select = $('#pt-coach');
        if (select && trainerName) {
          select.value = trainerName;
        }
        scrollToSection('#contact');
      });
    });

    // Membership billing toggle
    const billingBtns = $$('.billing-btn');
    const periodLabels = {
      monthly: '/ month',
      quarterly: '/ quarter',
      halfyearly: '/ 6 months',
      yearly: '/ year'
    };
    const cycleNames = {
      monthly: 'Monthly',
      quarterly: 'Quarterly',
      halfyearly: 'Half-Yearly',
      yearly: 'Yearly'
    };
    let activeCycle = 'monthly';

    billingBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        billingBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        activeCycle = btn.dataset.cycle || 'monthly';

        $$('.pricing-card').forEach((card) => {
          const amtEl = $('.amount', card);
          const periodEl = $('[data-period]', card);
          if (amtEl && amtEl.dataset[activeCycle]) {
            amtEl.textContent = amtEl.dataset[activeCycle];
          }
          if (periodEl) {
            periodEl.textContent = periodLabels[activeCycle] || '/ month';
          }
        });
      });
    });

    // Membership Join Now shortcut
    $$('.select-plan-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = btn.dataset.plan || 'Premium';
        const cycleLabel = cycleNames[activeCycle] || 'Monthly';
        const fullValue = `${tier} — ${cycleLabel}`;
        activateBookingTab('membership');
        const memSelect = $('#mem-plan');
        if (memSelect) {
          memSelect.value = fullValue;
        }
        scrollToSection('#contact');
      });
    });
  }

  /* --------------------------------------------------------------------------
     7. WORKOUT TIMETABLE (DESKTOP TABLE + MOBILE CARDS)
     -------------------------------------------------------------------------- */
  const TIMETABLE_DATA = [
    { day: 'Monday', time: '06:00 AM – 07:00 AM', session: 'Strength & Barbell Power', trainer: 'Marcus Vance', intensity: 'High' },
    { day: 'Monday', time: '06:00 PM – 06:50 PM', session: 'HIIT Fat-Burn Circuit', trainer: 'Elena Rostova', intensity: 'High' },
    { day: 'Tuesday', time: '07:00 AM – 08:00 AM', session: 'CrossFit WOD Conditioning', trainer: 'Vikram Nair', intensity: 'Very High' },
    { day: 'Tuesday', time: '07:00 PM – 07:50 PM', session: 'Power Yoga & Mobility', trainer: 'Maya Lin', intensity: 'Moderate' },
    { day: 'Wednesday', time: '06:30 AM – 07:30 AM', session: 'Bodybuilding Hypertrophy Split', trainer: 'Marcus Vance', intensity: 'High' },
    { day: 'Wednesday', time: '06:30 PM – 07:20 PM', session: 'Zumba Cardio Party', trainer: 'Maya Lin', intensity: 'Moderate' },
    { day: 'Thursday', time: '07:00 AM – 07:50 AM', session: 'Functional Turf & Kettlebells', trainer: 'Elena Rostova', intensity: 'High' },
    { day: 'Thursday', time: '07:00 PM – 08:00 PM', session: 'Beginner Weight Lifting Clinic', trainer: 'Marcus Vance', intensity: 'Beginner' },
    { day: 'Friday', time: '06:00 AM – 07:00 AM', session: 'CrossFit Athletic Engine', trainer: 'Vikram Nair', intensity: 'Very High' },
    { day: 'Friday', time: '06:00 PM – 06:50 PM', session: 'HIIT & Core Crusher', trainer: 'Elena Rostova', intensity: 'High' },
    { day: 'Saturday', time: '08:00 AM – 09:00 AM', session: 'Weekend Super-Circuit & Sleds', trainer: 'Vikram Nair', intensity: 'High' },
    { day: 'Saturday', time: '10:00 AM – 10:50 AM', session: 'Zumba & Dance Endurance', trainer: 'Maya Lin', intensity: 'Moderate' },
    { day: 'Sunday', time: '08:30 AM – 09:30 AM', session: 'Recovery Yoga & Deep Stretch', trainer: 'Maya Lin', intensity: 'Low–Moderate' }
  ];

  function initTimetable() {
    const container = $('#timetable-container');
    const dayTabs = $$('.day-tab');
    if (!container) return;

    function renderTimetable(selectedDay) {
      const rows = selectedDay === 'all'
        ? TIMETABLE_DATA
        : TIMETABLE_DATA.filter((item) => item.day === selectedDay);

      const desktopRowsHtml = rows
        .map(
          (r) => `
          <tr>
            <td><strong>${escapeHtml(r.day)}</strong></td>
            <td>${escapeHtml(r.time)}</td>
            <td><strong>${escapeHtml(r.session)}</strong></td>
            <td>${escapeHtml(r.trainer)}</td>
            <td><span class="slot-pill">${escapeHtml(r.intensity)}</span></td>
            <td><button type="button" class="btn btn-outline btn-sm tt-reserve-btn" data-session="${escapeHtml(r.session)}">Reserve</button></td>
          </tr>`
        )
        .join('');

      const mobileCardsHtml = rows
        .map(
          (r) => `
          <article class="tt-mobile-card">
            <div class="tt-mobile-top">
              <span class="tt-mobile-day">${escapeHtml(r.day)}</span>
              <span class="tt-mobile-time">${escapeHtml(r.time)}</span>
            </div>
            <h4>${escapeHtml(r.session)}</h4>
            <p class="tt-mobile-meta">Coach: ${escapeHtml(r.trainer)} &bull; Intensity: ${escapeHtml(r.intensity)}</p>
          </article>`
        )
        .join('');

      container.innerHTML = `
        <div class="timetable-table-wrap">
          <table class="timetable-table">
            <thead>
              <tr>
                <th>Day</th>
                <th>Timing</th>
                <th>Workout Session</th>
                <th>Coach</th>
                <th>Intensity</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>${desktopRowsHtml}</tbody>
          </table>
        </div>
        <div class="timetable-cards-mobile">${mobileCardsHtml}</div>
      `;

      $$('.tt-reserve-btn', container).forEach((btn) => {
        btn.addEventListener('click', () => {
          activateBookingTab('trial');
          scrollToSection('#contact');
        });
      });
    }

    dayTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        dayTabs.forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        renderTimetable(tab.dataset.day || 'all');
      });
    });

    renderTimetable('all');
  }

  /* --------------------------------------------------------------------------
     8. FITNESS CALCULATORS (5 WORKING CALCULATORS WITH VALIDATION)
     -------------------------------------------------------------------------- */
  function initCalculators() {
    const calcTabs = $$('.calc-tab');
    const calcPanels = $$('.calc-panel');

    calcTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        calcTabs.forEach((t) => t.classList.remove('active'));
        calcPanels.forEach((p) => p.classList.remove('active'));
        tab.classList.add('active');
        const targetPanel = $(`#calc-${tab.dataset.calc}`);
        if (targetPanel) targetPanel.classList.add('active');
      });
    });

    function bindAskBenzResultButton(container, promptText) {
      const btn = $('.ask-benz-calc-btn', container);
      if (btn) {
        btn.addEventListener('click', () => {
          window.BenzAssistant?.openAndAsk(promptText);
        });
      }
    }

    // 1. BMI Calculator
    const formBmi = $('#form-bmi');
    if (formBmi) {
      formBmi.addEventListener('submit', (e) => {
        e.preventDefault();
        const height = parseFloat($('#bmi-height').value);
        const weight = parseFloat($('#bmi-weight').value);
        const err = $('#bmi-error');
        const res = $('#bmi-result');
        err.textContent = '';

        if (!height || height < 100 || height > 250 || !weight || weight < 25 || weight > 300) {
          err.textContent = 'Please enter a valid height (100–250 cm) and weight (25–300 kg).';
          return;
        }

        const heightM = height / 100;
        const bmi = weight / (heightM * heightM);
        const bmiRounded = bmi.toFixed(1);

        let category = 'Normal Weight';
        if (bmi < 18.5) category = 'Underweight';
        else if (bmi < 25) category = 'Normal / Healthy Weight';
        else if (bmi < 30) category = 'Overweight';
        else category = 'Obese Range';

        const minHealthy = (18.5 * heightM * heightM).toFixed(1);
        const maxHealthy = (24.9 * heightM * heightM).toFixed(1);
        const markerPos = Math.min(Math.max(((bmi - 14) / (38 - 14)) * 100, 3), 97);

        res.innerHTML = `
          <div>
            <div class="result-main-val">${bmiRounded} <span style="font-size:1.1rem;color:var(--text-muted);">kg/m&sup2;</span></div>
            <span class="result-badge">${category}</span>
            <div class="bmi-bar"><div class="bmi-marker" style="left:${markerPos}%;"></div></div>
            <div class="result-breakdown">
              <div>Estimated Healthy Weight Range: <strong>${minHealthy} kg – ${maxHealthy} kg</strong></div>
              <div style="color:var(--text-muted);font-size:0.82rem;">Note: BMI does not distinguish muscle from body fat.</div>
            </div>
            <button type="button" class="btn btn-outline btn-sm result-ask-benz ask-benz-calc-btn">Ask BENZ to Explain My BMI</button>
          </div>
        `;
        bindAskBenzResultButton(res, `My BMI is ${bmiRounded} (${category}). What does this mean and what should I focus on?`);
      });
    }

    // 2. BMR Calculator (Mifflin-St Jeor)
    const formBmr = $('#form-bmr');
    if (formBmr) {
      formBmr.addEventListener('submit', (e) => {
        e.preventDefault();
        const gender = $('#bmr-gender').value;
        const age = parseInt($('#bmr-age').value, 10);
        const height = parseFloat($('#bmr-height').value);
        const weight = parseFloat($('#bmr-weight').value);
        const err = $('#bmr-error');
        const res = $('#bmr-result');
        err.textContent = '';

        if (!age || age < 14 || age > 100 || !height || height < 100 || height > 250 || !weight || weight < 25 || weight > 300) {
          err.textContent = 'Enter valid age (14–100), height (100–250 cm), and weight (25–300 kg).';
          return;
        }

        const base = 10 * weight + 6.25 * height - 5 * age;
        const bmr = Math.round(gender === 'male' ? base + 5 : base - 161);

        res.innerHTML = `
          <div>
            <div class="result-main-val">${bmr.toLocaleString()} <span style="font-size:1.1rem;color:var(--text-muted);">kcal/day</span></div>
            <span class="result-badge">Basal Metabolic Rate (Resting Burn)</span>
            <div class="result-breakdown">
              <div>Sedentary Maintenance (~1.2x): <strong>${Math.round(bmr * 1.2).toLocaleString()} kcal</strong></div>
              <div>Moderate Training (~1.55x): <strong>${Math.round(bmr * 1.55).toLocaleString()} kcal</strong></div>
            </div>
            <button type="button" class="btn btn-outline btn-sm result-ask-benz ask-benz-calc-btn">Ask BENZ About My BMR</button>
          </div>
        `;
        bindAskBenzResultButton(res, `My estimated BMR is ${bmr} kcal/day. How should I use BMR for fat loss or muscle gain?`);
      });
    }

    // 3. Daily Calorie Calculator (TDEE + Macros)
    const formCal = $('#form-calories');
    if (formCal) {
      formCal.addEventListener('submit', (e) => {
        e.preventDefault();
        const gender = $('#cal-gender').value;
        const age = parseInt($('#cal-age').value, 10);
        const height = parseFloat($('#cal-height').value);
        const weight = parseFloat($('#cal-weight').value);
        const activity = parseFloat($('#cal-activity').value);
        const goal = $('#cal-goal').value;
        const err = $('#cal-error');
        const res = $('#cal-result');
        err.textContent = '';

        if (!age || age < 14 || age > 100 || !height || height < 100 || height > 250 || !weight || weight < 25 || weight > 300) {
          err.textContent = 'Enter valid age (14–100), height (100–250 cm), and weight (25–300 kg).';
          return;
        }

        const bmr = 10 * weight + 6.25 * height - 5 * age + (gender === 'male' ? 5 : -161);
        const maintenance = Math.round(bmr * activity);

        let targetCalories = maintenance;
        let goalLabel = 'Maintenance Calories';
        if (goal === 'loss') {
          targetCalories = Math.max(1200, maintenance - 500);
          goalLabel = 'Weight Loss Target (-500 kcal)';
        } else if (goal === 'gain') {
          targetCalories = maintenance + 300;
          goalLabel = 'Lean Muscle Gain (+300 kcal)';
        }

        const proteinG = Math.round(weight * 1.8);
        const fatG = Math.round((targetCalories * 0.25) / 9);
        const carbG = Math.max(50, Math.round((targetCalories - proteinG * 4 - fatG * 9) / 4));

        res.innerHTML = `
          <div>
            <div class="result-main-val">${targetCalories.toLocaleString()} <span style="font-size:1.1rem;color:var(--text-muted);">kcal/day</span></div>
            <span class="result-badge">${goalLabel}</span>
            <div class="result-breakdown">
              <div>Estimated Maintenance (TDEE): <strong>${maintenance.toLocaleString()} kcal/day</strong></div>
              <div>Suggested Macro Estimate: <strong>${proteinG}g Protein</strong> &bull; <strong>${carbG}g Carbs</strong> &bull; <strong>${fatG}g Fats</strong></div>
            </div>
            <button type="button" class="btn btn-outline btn-sm result-ask-benz ask-benz-calc-btn">Ask BENZ for a Meal Plan</button>
          </div>
        `;
        bindAskBenzResultButton(res, `My daily calorie target is ${targetCalories} kcal with ${proteinG}g protein. Suggest a meal plan.`);
      });
    }

    // 4. Ideal Weight Calculator
    const formIdeal = $('#form-ideal');
    if (formIdeal) {
      formIdeal.addEventListener('submit', (e) => {
        e.preventDefault();
        const gender = $('#ideal-gender').value;
        const height = parseFloat($('#ideal-height').value);
        const err = $('#ideal-error');
        const res = $('#ideal-result');
        err.textContent = '';

        if (!height || height < 120 || height > 240) {
          err.textContent = 'Please enter a valid height between 120 cm and 240 cm.';
          return;
        }

        const heightIn = height / 2.54;
        const inchesOver5Ft = heightIn - 60;
        const devineKg = (gender === 'male' ? 50 : 45.5) + 2.3 * inchesOver5Ft;
        const heightM = height / 100;
        const bmiLow = (18.5 * heightM * heightM).toFixed(1);
        const bmiHigh = (24.9 * heightM * heightM).toFixed(1);

        res.innerHTML = `
          <div>
            <div class="result-main-val">${Math.max(35, devineKg).toFixed(1)} <span style="font-size:1.1rem;color:var(--text-muted);">kg (Devine Est.)</span></div>
            <span class="result-badge">Healthy BMI Range: ${bmiLow} – ${bmiHigh} kg</span>
            <div class="result-breakdown">
              <div>Athletes with higher lean muscle mass often sit comfortably near or slightly above the upper end of standard charts.</div>
            </div>
            <button type="button" class="btn btn-outline btn-sm result-ask-benz ask-benz-calc-btn">Ask BENZ About Healthy Weight</button>
          </div>
        `;
        bindAskBenzResultButton(res, `My estimated ideal weight range is ${bmiLow}–${bmiHigh} kg. How should I set my fitness goal?`);
      });
    }

    // 5. Daily Water Intake Calculator
    const formWater = $('#form-water');
    if (formWater) {
      formWater.addEventListener('submit', (e) => {
        e.preventDefault();
        const weight = parseFloat($('#water-weight').value);
        const workoutMin = parseFloat($('#water-workout').value);
        const climateBonus = parseFloat($('#water-climate').value) || 0;
        const err = $('#water-error');
        const res = $('#water-result');
        err.textContent = '';

        if (!weight || weight < 25 || weight > 300 || isNaN(workoutMin) || workoutMin < 0 || workoutMin > 360) {
          err.textContent = 'Enter a valid weight (25–300 kg) and workout duration (0–360 min).';
          return;
        }

        const baseLiters = weight * 0.035;
        const workoutLiters = (workoutMin / 30) * 0.35;
        const totalLiters = baseLiters + workoutLiters + climateBonus;
        const glasses = Math.round((totalLiters * 1000) / 250);

        res.innerHTML = `
          <div>
            <div class="result-main-val">${totalLiters.toFixed(2)} <span style="font-size:1.1rem;color:var(--text-muted);">Liters / day</span></div>
            <span class="result-badge">Approx. ${glasses} Glasses (250 ml each)</span>
            <div class="result-breakdown">
              <div>Baseline for ${weight} kg: <strong>${baseLiters.toFixed(2)} L</strong></div>
              <div>Training &amp; Climate Add-on: <strong>+${(workoutLiters + climateBonus).toFixed(2)} L</strong></div>
            </div>
            <button type="button" class="btn btn-outline btn-sm result-ask-benz ask-benz-calc-btn">Ask BENZ Hydration Tips</button>
          </div>
        `;
        bindAskBenzResultButton(res, `My water intake estimate is ${totalLiters.toFixed(2)} liters per day. Share practical hydration tips.`);
      });
    }
  }

  /* --------------------------------------------------------------------------
     9. NUTRITION HUB & FAQ ACCORDION
     -------------------------------------------------------------------------- */
  function initNutritionAndFaq() {
    const nutriTabs = $$('.nutri-tab');
    const nutriPanels = $$('.nutri-panel');

    nutriTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        nutriTabs.forEach((t) => t.classList.remove('active'));
        nutriPanels.forEach((p) => p.classList.remove('active'));
        tab.classList.add('active');
        const panel = $(`#nutri-${tab.dataset.nutri}`);
        if (panel) panel.classList.add('active');
      });
    });

    const dietPills = $$('.diet-pill');
    const nutriCards = $$('.nutri-card');
    dietPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        dietPills.forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        const diet = pill.dataset.diet;
        nutriCards.forEach((card) => {
          const match = diet === 'all' || card.dataset.dietType === diet;
          card.classList.toggle('hidden-card', !match);
        });
      });
    });

    // FAQ Accordion
    $$('.faq-question').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = btn.closest('.faq-item');
        const isActive = item.classList.contains('active');
        $$('.faq-item').forEach((i) => {
          i.classList.remove('active');
          const q = $('.faq-question', i);
          if (q) q.setAttribute('aria-expanded', 'false');
        });
        if (!isActive) {
          item.classList.add('active');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
    });
  }

  /* --------------------------------------------------------------------------
     10. BOOKING, CONTACT & NEWSLETTER FORMS (BACKEND API)
     -------------------------------------------------------------------------- */
  function initForms() {
    const bookingTabs = $$('.booking-tab');
    const bookingForms = $$('.booking-form');

    bookingTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        bookingTabs.forEach((t) => t.classList.remove('active'));
        bookingForms.forEach((f) => f.classList.remove('active'));
        tab.classList.add('active');
        const form = $(`#form-${tab.dataset.form}`);
        if (form) form.classList.add('active');
      });
    });

    async function postToApi(endpoint, payload) {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      let data = {};
      try {
        data = await response.json();
      } catch (_) {
        data = {};
      }
      if (!response.ok) {
        const detail = Array.isArray(data.detail)
          ? data.detail.map((item) => item.msg).join(', ')
          : data.detail;
        throw new Error(detail || 'The server could not save your request. Please try again.');
      }
      return data;
    }

    function handleApiForm(formId, validatorFn, endpoint, payloadFn, successTitle) {
      const form = $(formId);
      if (!form) return;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const feedback = $('.form-feedback', form);
        const submitButton = $('button[type="submit"]', form);
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        const errorMsg = validatorFn();
        if (errorMsg) {
          feedback.classList.add('error');
          feedback.textContent = errorMsg;
          return;
        }

        const originalButtonText = submitButton ? submitButton.textContent : '';
        if (submitButton) {
          submitButton.disabled = true;
          submitButton.textContent = 'Submitting...';
        }

        try {
          const result = await postToApi(endpoint, payloadFn());
          feedback.classList.add('success');
          feedback.textContent = `${successTitle} — ${result.message || 'Your request was saved.'}`;
          form.reset();
        } catch (error) {
          feedback.classList.add('error');
          feedback.textContent = error.message || 'Unable to connect to the backend. Please try again.';
        } finally {
          if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = originalButtonText;
          }
        }
      });
    }

    handleApiForm(
      '#form-membership',
      () => {
        const name = $('#mem-name').value.trim();
        const email = $('#mem-email').value.trim();
        const phone = $('#mem-phone').value.trim();
        const plan = $('#mem-plan').value;
        if (name.length < 2) return 'Please enter your full name.';
        if (!isValidEmail(email)) return 'Please enter a valid email address.';
        if (!isValidPhone(phone)) return 'Please enter a valid phone number (7–15 digits).';
        if (!plan) return 'Please select a membership plan.';
        return null;
      },
      '/api/members',
      () => ({
        name: $('#mem-name').value.trim(),
        email: $('#mem-email').value.trim(),
        phone: $('#mem-phone').value.trim(),
        plan: $('#mem-plan').value,
        goal: $('#mem-goal').value.trim()
      }),
      'Membership enquiry received'
    );

    handleApiForm(
      '#form-trainer',
      () => {
        const name = $('#pt-name').value.trim();
        const phone = $('#pt-phone').value.trim();
        const coach = $('#pt-coach').value;
        const date = $('#pt-date').value;
        const email = $('#pt-email').value.trim();
        if (name.length < 2) return 'Please enter your full name.';
        if (!isValidPhone(phone)) return 'Please enter a valid phone number.';
        if (!coach) return 'Please select a personal trainer.';
        if (!date) return 'Please choose a preferred date.';
        if (!isValidEmail(email)) return 'Please enter a valid email address.';
        return null;
      },
      '/api/trainer-bookings',
      () => ({
        name: $('#pt-name').value.trim(),
        phone: $('#pt-phone').value.trim(),
        coach: $('#pt-coach').value,
        booking_date: $('#pt-date').value,
        time_slot: $('#pt-time').value,
        email: $('#pt-email').value.trim()
      }),
      'Trainer session request sent'
    );

    handleApiForm(
      '#form-trial',
      () => {
        const name = $('#trial-name').value.trim();
        const email = $('#trial-email').value.trim();
        const phone = $('#trial-phone').value.trim();
        const date = $('#trial-date').value;
        if (name.length < 2) return 'Please enter your full name.';
        if (!isValidEmail(email)) return 'Please enter a valid email address.';
        if (!isValidPhone(phone)) return 'Please enter a valid phone number.';
        if (!date) return 'Please select your trial visit date.';
        return null;
      },
      '/api/trial-bookings',
      () => ({
        name: $('#trial-name').value.trim(),
        email: $('#trial-email').value.trim(),
        phone: $('#trial-phone').value.trim(),
        visit_date: $('#trial-date').value,
        program: $('#trial-program').value
      }),
      'Free trial request received'
    );

    handleApiForm(
      '#form-general',
      () => {
        const name = $('#con-name').value.trim();
        const email = $('#con-email').value.trim();
        const subject = $('#con-subject').value.trim();
        const msg = $('#con-msg').value.trim();
        if (name.length < 2) return 'Please enter your name.';
        if (!isValidEmail(email)) return 'Please enter a valid email address.';
        if (subject.length < 3) return 'Please enter a subject.';
        if (msg.length < 10) return 'Please enter a message (at least 10 characters).';
        return null;
      },
      '/api/contact',
      () => ({
        name: $('#con-name').value.trim(),
        email: $('#con-email').value.trim(),
        subject: $('#con-subject').value.trim(),
        message: $('#con-msg').value.trim()
      }),
      'Contact message submitted'
    );

    // Newsletter subscription is stored by the backend.
    const nlForm = $('#newsletter-form');
    if (nlForm) {
      nlForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = $('#newsletter-email').value.trim();
        const feedback = $('#newsletter-feedback');
        const submitButton = $('button[type="submit"]', nlForm);
        feedback.className = 'form-feedback';
        feedback.textContent = '';

        if (!isValidEmail(email)) {
          feedback.classList.add('error');
          feedback.textContent = 'Please enter a valid email address.';
          return;
        }

        const originalButtonText = submitButton ? submitButton.textContent : '';
        if (submitButton) {
          submitButton.disabled = true;
          submitButton.textContent = 'Subscribing...';
        }
        try {
          const result = await postToApi('/api/newsletter', { email });
          feedback.classList.add('success');
          feedback.textContent = result.message;
          nlForm.reset();
        } catch (error) {
          feedback.classList.add('error');
          feedback.textContent = error.message || 'Unable to subscribe right now. Please try again.';
        } finally {
          if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = originalButtonText;
          }
        }
      });
    }

    // Copy placeholder address button
    const copyBtn = $('#copy-address-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const addr = '742 Apex Performance Blvd, Metro District, Suite 100';
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(addr).catch(() => {});
        }
        const orig = copyBtn.textContent;
        copyBtn.textContent = 'Address Copied!';
        setTimeout(() => {
          copyBtn.textContent = orig;
        }, 1800);
      });
    }
  }

  /* --------------------------------------------------------------------------
     11. BENZ AI — PERSONAL FITNESS ASSISTANT (MODULAR & API-READY ARCHITECTURE)
     -------------------------------------------------------------------------- */
  const BENZ_CONFIG = {
    name: 'BENZ',
    tagline: 'Your Fitness. Your Power. Your AI.',
    welcomeMessage:
      "Hey! I'm BENZ, your personal fitness assistant. Welcome to POWER HOUSE! 💪 How can I help you reach your fitness goals today?",
    // BENZ uses the server-side curated gym FAQ assistant. No private keys are stored in frontend code.
    useBackendApi: true,
    backendEndpoint: '/api/benz-chat'
  };

  class BenzFitnessAssistant {
    constructor() {
      this.fab = $('#benz-fab');
      this.windowEl = $('#benz-window');
      this.messagesEl = $('#benz-messages');
      this.formEl = $('#benz-input-form');
      this.inputEl = $('#benz-input');
      this.clearBtn = $('#benz-clear');
      this.minimizeBtn = $('#benz-minimize');
      this.closeBtn = $('#benz-close');
      this.isBusy = false;
      this.history = [];

      this.bindEvents();
      this.resetConversation();
    }

    bindEvents() {
      if (this.fab) {
        this.fab.addEventListener('click', () => {
          const isOpen = this.windowEl.classList.contains('open');
          if (isOpen && !this.windowEl.classList.contains('minimized')) {
            this.close();
          } else {
            this.open();
          }
        });
      }

      if (this.closeBtn) this.closeBtn.addEventListener('click', () => this.close());
      if (this.minimizeBtn) {
        this.minimizeBtn.addEventListener('click', () => {
          this.windowEl.classList.toggle('minimized');
        });
      }
      if (this.clearBtn) {
        this.clearBtn.addEventListener('click', () => this.resetConversation());
      }

      if (this.formEl) {
        this.formEl.addEventListener('submit', (e) => {
          e.preventDefault();
          const text = this.inputEl.value.trim();
          if (!text || this.isBusy) return;
          this.inputEl.value = '';
          this.handleUserMessage(text);
        });
      }

      // Quick suggestion chips inside chatbot
      $$('.benz-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          const query = chip.dataset.query || chip.textContent.trim();
          if (!this.isBusy) this.handleUserMessage(query);
        });
      });

      // Nav & Hero triggers to open BENZ
      $$('.open-benz-trigger, [data-open-benz="true"]').forEach((trigger) => {
        trigger.addEventListener('click', (e) => {
          if (trigger.getAttribute('href') === '#benz-ai') {
            // Allow smooth scroll or open directly
            setTimeout(() => this.open(), 250);
          } else {
            e.preventDefault();
            this.open();
          }
        });
      });

      // Quick launch buttons in BENZ showcase section
      $$('.benz-quick-launch').forEach((btn) => {
        btn.addEventListener('click', () => {
          const prompt = btn.dataset.prompt;
          if (prompt) this.openAndAsk(prompt);
        });
      });
    }

    open() {
      if (!this.windowEl) return;
      this.windowEl.classList.add('open');
      this.windowEl.classList.remove('minimized');
      this.windowEl.setAttribute('aria-hidden', 'false');
      this.fab?.setAttribute('aria-expanded', 'true');
      setTimeout(() => this.inputEl?.focus(), 160);
    }

    close() {
      if (!this.windowEl) return;
      this.windowEl.classList.remove('open');
      this.windowEl.setAttribute('aria-hidden', 'true');
      this.fab?.setAttribute('aria-expanded', 'false');
    }

    openAndAsk(promptText) {
      this.open();
      if (!this.isBusy) {
        this.handleUserMessage(promptText);
      }
    }

    resetConversation() {
      this.history = [];
      if (this.messagesEl) {
        this.messagesEl.innerHTML = '';
        this.appendMessage('bot', BENZ_CONFIG.welcomeMessage);
      }
    }

    appendMessage(sender, text) {
      if (!this.messagesEl) return;
      const wrapper = document.createElement('div');
      wrapper.className = `benz-msg ${sender}`;

      const bubble = document.createElement('div');
      bubble.className = 'benz-bubble';
      bubble.textContent = text;

      const time = document.createElement('span');
      time.className = 'benz-msg-time';
      time.textContent = sender === 'bot' ? `BENZ • ${formatTimeNow()}` : `You • ${formatTimeNow()}`;

      wrapper.appendChild(bubble);
      wrapper.appendChild(time);
      this.messagesEl.appendChild(wrapper);
      this.messagesEl.scrollTop = this.messagesEl.scrollHeight;

      this.history.push({ role: sender === 'bot' ? 'assistant' : 'user', content: text });
    }

    showTyping() {
      const typing = document.createElement('div');
      typing.className = 'benz-typing';
      typing.id = 'benz-typing-indicator';
      typing.setAttribute('aria-label', 'BENZ is typing');
      typing.innerHTML = '<span></span><span></span><span></span>';
      this.messagesEl.appendChild(typing);
      this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
      return typing;
    }

    async handleUserMessage(userText) {
      this.appendMessage('user', userText);
      this.isBusy = true;
      const typingEl = this.showTyping();

      try {
        const reply = await this.getReply(userText);
        typingEl.remove();
        this.appendMessage('bot', reply);
      } catch (err) {
        console.error('BENZ backend request failed:', err);
        typingEl.remove();
        this.appendMessage(
          'bot',
          "I'm having trouble reaching the BENZ service right now. Please refresh the page and try again. If the problem continues, the website administrator should check the Render service logs."
        );
      } finally {
        this.isBusy = false;
      }
    }

    async getReply(userText) {
      // Future Backend AI Integration Hook (no frontend secrets)
      if (BENZ_CONFIG.useBackendApi) {
        const response = await fetch(BENZ_CONFIG.backendEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: userText, history: this.history.slice(-10) })
        });
        if (!response.ok) {
          const details = await response.text();
          throw new Error(`BENZ API returned ${response.status}: ${details.slice(0, 240)}`);
        }
        const data = await response.json();
        if (!data || typeof data.reply !== 'string' || !data.reply.trim()) {
          throw new Error('BENZ API response did not contain a reply.');
        }
        const sources = Array.isArray(data.sources) ? data.sources : [];
        const sourceLine = sources.length
          ? `\n\nSources: ${sources.map((item) => `${item.source}, page ${item.page}`).join(' | ')}`
          : '';
        return `${data.reply}${sourceLine}`;
      }

      // Fallback response delay for local demo mode (backend mode is enabled by default)
      const delay = 480 + Math.floor(Math.random() * 420);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return this.generateDemoResponse(userText);
    }

    generateDemoResponse(rawInput) {
      const q = rawInput.toLowerCase().trim();

      // 1. Inline quick BMI calculation if user types numbers like "175cm 72kg" or "bmi 175 72"
      const bmiMatch = q.match(/(\d{2,3})\s*(?:cm)?[\s,/]+(\d{2,3}(?:\.\d+)?)\s*(?:kg)?/);
      if (q.includes('bmi') && bmiMatch) {
        const h = parseFloat(bmiMatch[1]);
        const w = parseFloat(bmiMatch[2]);
        if (h >= 100 && h <= 240 && w >= 30 && w <= 250) {
          const bmi = (w / Math.pow(h / 100, 2)).toFixed(1);
          let cat = 'Normal Weight';
          if (bmi < 18.5) cat = 'Underweight';
          else if (bmi >= 25 && bmi < 30) cat = 'Overweight';
          else if (bmi >= 30) cat = 'Obese Range';
          return `Quick BMI Estimate for ${h} cm & ${w} kg:\n• BMI: ${bmi} (${cat})\n\nRemember, BMI is a general estimate (not medical advice) and doesn't separate muscle from fat. Want a workout or calorie plan based on your goal?`;
        }
      }

      // 2. Greetings
      if (/^(hi|hello|hey|yo|hola|good morning|good evening|namaste)\b/.test(q)) {
        return "Hey! Great to see you at POWER HOUSE! 💪 Tell me your main goal — weight loss, muscle gain, beginner workout, diet ideas, or membership info — and I'll guide you step by step.";
      }

      // 3. Home workouts
      if (q.includes('home workout') || q.includes('at home') || q.includes('no equipment')) {
        return "Here's a crisp 25-Minute No-Equipment Home Workout:\n• Warm-up (3 min): Jumping jacks + arm circles\n• 3–4 Rounds (40s work / 20s rest):\n  1. Bodyweight Squats (or Squat Jumps)\n  2. Push-Ups (incline or knee if needed)\n  3. Reverse Lunges\n  4. Plank Shoulder Taps\n  5. Glute Bridges\n\nStay consistent 4x/week, and whenever you're ready for heavy progressive overload, POWER HOUSE has you covered!";
      }

      // 4. Beginner workout
      if (q.includes('beginner') && (q.includes('workout') || q.includes('plan') || q.includes('start') || q.includes('gym'))) {
        return "Beginner 3-Day Full-Body Starter Plan (Mon / Wed / Fri):\n1. Goblet Squat or Leg Press — 3 x 10–12\n2. Dumbbell Chest Press or Push-Up — 3 x 10\n3. Lat Pulldown or Assisted Row — 3 x 10–12\n4. Dumbbell Shoulder Press — 2 x 10\n5. Plank Hold — 3 x 30 sec\n6. 15 min Brisk Incline Walk\n\nFocus on clean form first, add weight slowly each week, and try our Beginner Training track!";
      }

      // 5. Intermediate / Advanced / Create My Workout Plan
      if (q.includes('workout plan') || q.includes('create my workout') || q.includes('split') || q.includes('intermediate') || q.includes('advanced')) {
        return "Here is a proven 4-Day Upper / Lower Power Split:\n• Day 1 (Upper Strength): Bench Press 4x6, Barbell Row 4x8, Overhead Press 3x8, Pull-Ups 3xMax\n• Day 2 (Lower Power): Squats 4x6, Romanian Deadlift 3x8, Walking Lunges 3x12, Calf Raises 4x15\n• Day 3: Active Recovery / Yoga or 30 min Zone-2 Cardio\n• Day 4 (Upper Hypertrophy): Incline DB Press 3x10, Cable Row 3x12, Lateral Raises 4x15, Arms Superset\n• Day 5 (Lower Hypertrophy): Leg Press 4x12, Hamstring Curls 3x12, Bulgarian Split Squats 3x10, Core\n\nWant a 3-day beginner version or a home workout instead?";
      }

      // 6. Weight Loss Tips
      if (q.includes('weight loss') || q.includes('fat loss') || q.includes('lose weight') || q.includes('slim') || q.includes('belly')) {
        return "BENZ's Top 5 Sustainable Weight-Loss Rules:\n1. Moderate Deficit: Eat 300–500 kcal below your TDEE (use our Daily Calorie Calculator!).\n2. Keep Protein High: 1.6–2.0g per kg body weight protects lean muscle and controls hunger.\n3. Lift Weights 3–4x/Week: Muscle keeps your metabolism strong.\n4. Daily Steps + HIIT: Aim for 8,000+ steps daily + 2 HIIT sessions/week.\n5. Hydration & Sleep: Drink 3L+ water and sleep 7–8 hours.\n\nConsistency beats crash diets every time!";
      }

      // 7. Muscle Gain Tips
      if (q.includes('muscle gain') || q.includes('build muscle') || q.includes('bulking') || q.includes('hypertrophy') || q.includes('strength')) {
        return "To build lean muscle efficiently:\n1. Progressive Overload: Gradually increase weight, reps, or control each week.\n2. Small Calorie Surplus: +250 to +350 kcal above maintenance.\n3. Protein Target: ~1.8–2.2g protein per kg body weight spread across 4 meals.\n4. Compound Lifts First: Squats, presses, rows, and deadlifts drive maximum growth.\n5. Recover Hard: Muscles grow during rest — aim for 7–9 hours of sleep!";
      }

      // 8. Diet / Nutrition / Veg & Non-Veg
      if (q.includes('diet') || q.includes('meal') || q.includes('food') || q.includes('nutrition') || q.includes('protein') || q.includes('veg')) {
        if (q.includes('veg') && !q.includes('non-veg') && !q.includes('nonveg')) {
          return "Vegetarian High-Protein Sample Day:\n• Breakfast: Oats + milk/soy milk + chia seeds + 1 scoop whey/plant protein\n• Lunch: 150g grilled paneer or tofu, brown rice, dal & salad\n• Snack: Roasted chana + Greek yogurt or soya chunks (50g)\n• Dinner: Quinoa/rotis + chickpeas + sautéed greens\n\nCheck the Nutrition Hub section for full protein grams per serving!";
        }
        return "Balanced Fitness Meal Framework:\n• Veg Protein Stars: Paneer, tofu, soya chunks, Greek yogurt, lentils, whey/pea protein.\n• Non-Veg Protein Stars: Chicken breast, eggs/egg whites, salmon, tuna, lean turkey.\n• Smart Carbs: Oats, rice, sweet potato, whole-grain roti, fruit.\n• Healthy Fats: Nuts, seeds, olive oil, avocado.\n\nTell me if you prefer Vegetarian or Non-Vegetarian and whether your goal is fat loss or muscle gain!";
      }

      // 9. Fitness Calculators (BMI, BMR, Calories, Water, Ideal Weight)
      if (q.includes('bmi') || q.includes('bmr') || q.includes('calorie') || q.includes('tdee') || q.includes('water') || q.includes('ideal weight') || q.includes('calculator')) {
        return "I can help explain our 5 Fitness Calculators:\n• BMI: Weight-to-height ratio (general screening estimate, doesn't measure muscle).\n• BMR: Calories your body burns at complete rest.\n• Daily Calories (TDEE): BMR × Activity Level — use -500 kcal for fat loss or +300 kcal for lean gain.\n• Water Intake: ~35 ml/kg + extra for workout sweat.\n\nTip: Try typing 'BMI 175cm 72kg' right here, or scroll to the Calculators section! (All results are estimates, not medical advice.)";
      }

      // 10. Membership Plans & Prices
      if (q.includes('membership') || q.includes('price') || q.includes('cost') || q.includes('plan') || q.includes('fee') || q.includes('join')) {
        return "POWER HOUSE Sample Membership Tiers (Monthly):\n• Basic ($49/mo): Full gym floor, locker/shower suites, onboarding + BENZ AI.\n• Premium ($89/mo — Most Popular): Unlimited group classes (HIIT, CrossFit, Yoga, Zumba), body scans, 2 PT sessions/quarter.\n• Elite ($149/mo): 4 PT sessions/month, priority locker/booking, weekly nutrition check-ins.\n\nQuarterly (Save 10%), Half-Yearly (Save 18%) & Yearly (Save 25%) options are also available! (Sample rates shown — editable before launch.)";
      }

      // 11. Programs
      if (q.includes('program') || q.includes('crossfit') || q.includes('yoga') || q.includes('zumba') || q.includes('hiit') || q.includes('cardio')) {
        return "POWER HOUSE offers 14 specialized programs:\nWeight Training, Strength Training, Bodybuilding, Cardio Training, HIIT, CrossFit, Yoga, Zumba, Personal Training, Functional Training, Weight Loss, Muscle Building, Beginner Training & Advanced Training.\n\nScroll to the Programs section and click 'Learn More' on any card to see full details!";
      }

      // 12. Trainers
      if (q.includes('trainer') || q.includes('coach') || q.includes('pt')) {
        return "Our Elite Coaching Team:\n• Marcus Vance (12+ yrs) — Head of Strength & Bodybuilding\n• Elena Rostova (9+ yrs) — HIIT, Fat Loss & Functional\n• Vikram Nair (10+ yrs) — CrossFit & Athletic Performance\n• Maya Lin (8+ yrs) — Power Yoga, Mobility & Zumba\n\nYou can book a session directly in the Trainers or Booking section!";
      }

      // 13. Timetable, Facilities & Contact
      if (q.includes('timetable') || q.includes('schedule') || q.includes('timing') || q.includes('hours') || q.includes('open')) {
        return "POWER HOUSE Hours:\n• Mon–Sat: 5:00 AM – 11:00 PM\n• Sunday: 6:00 AM – 9:00 PM\n\nGroup classes run morning (6:00–8:00 AM) and evening (6:00–8:00 PM), plus weekend sessions. Check the Timetable section for the full weekly filterable schedule!";
      }

      if (q.includes('facility') || q.includes('facilities') || q.includes('equipment') || q.includes('shower') || q.includes('locker')) {
        return "POWER HOUSE Facilities include:\n• Modern Biomechanical Gym Equipment\n• Dedicated Heavy Weight Training Area\n• Curved Treadmill & Rower Cardio Zone\n• Private Personal Training Turf Bay\n• Group Workout Studio (HIIT, Yoga, Zumba, CrossFit)\n• Smart Digital Locker Rooms & Spa-Grade Showers!";
      }

      if (q.includes('contact') || q.includes('address') || q.includes('phone') || q.includes('location') || q.includes('trial')) {
        return "You can reach POWER HOUSE via our Booking & Contact section (or WhatsApp floating button):\n• Address (Placeholder): 742 Apex Performance Blvd, Metro District\n• Phone (Placeholder): +1 (555) 019-4820\n• Free 1-Day Trial Pass: Available in the Booking tab!";
      }

      // 14. Polite fallback for unknown / off-topic questions
      return "I'm glad you asked! Right now I'm running in demo fitness assistant mode focused on workouts, nutrition, BMI/BMR/calorie estimates, and POWER HOUSE memberships & programs.\n\nTry asking:\n• 'Create my workout plan'\n• 'Suggest a vegetarian diet'\n• 'Weight loss tips'\n• 'Membership details'\n• 'BMI 175cm 72kg'";
    }
  }

  /* --------------------------------------------------------------------------
     INITIALIZE ALL MODULES
     -------------------------------------------------------------------------- */
  document.addEventListener('DOMContentLoaded', () => {
    initPreloader();
    initImageFallbacks();
    initNavigation();
    initAnimations();
    initPrograms();
    initModalsAndGallery();
    initTrainersAndMembership();
    initTimetable();
    initCalculators();
    initNutritionAndFaq();
    initForms();
    window.BenzAssistant = new BenzFitnessAssistant();
  });
})();
