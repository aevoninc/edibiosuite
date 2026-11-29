// ─── Edibio Suite Landing Page JavaScript Logic ─────────────────────────────

document.addEventListener('DOMContentLoaded', () => {

  // 1. Mobile Menu Toggle
  const hamburger = document.getElementById('hamburger');
  const navLinks = document.getElementById('navLinks');

  if (hamburger && navLinks) {
    hamburger.addEventListener('click', () => {
      navLinks.classList.toggle('open');
      hamburger.classList.toggle('active');
    });

    navLinks.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        navLinks.classList.remove('open');
        hamburger.classList.remove('active');
      });
    });
  }

  // 2. Navbar Scroll Shadow & Active Link Highlight
  const navbar = document.getElementById('navbar');
  const sections = document.querySelectorAll('section[id]');

  window.addEventListener('scroll', () => {
    if (window.scrollY > 20) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }

    let current = '';
    sections.forEach(section => {
      const sectionTop = section.offsetTop - 100;
      const sectionHeight = section.offsetHeight;
      if (window.scrollY >= sectionTop && window.scrollY < sectionTop + sectionHeight) {
        current = section.getAttribute('id');
      }
    });

    const links = document.querySelectorAll('.nav-link');
    links.forEach(link => {
      link.classList.remove('active');
      if (link.getAttribute('href') === `#${current}`) {
        link.classList.add('active');
      }
    });
  });

  // 3. Stats Counter Animation
  const statNumbers = document.querySelectorAll('.stat-number');
  let statsAnimated = false;

  function animateCounters() {
    const statsSection = document.querySelector('.stats-strip');
    if (!statsSection) return;

    const rect = statsSection.getBoundingClientRect();
    if (rect.top <= window.innerHeight && !statsAnimated) {
      statsAnimated = true;
      statNumbers.forEach(stat => {
        const target = parseInt(stat.getAttribute('data-count'), 10);
        let count = 0;
        const speed = target > 100 ? Math.ceil(target / 40) : 1;
        const interval = setInterval(() => {
          count += speed;
          if (count >= target) {
            stat.textContent = target;
            clearInterval(interval);
          } else {
            stat.textContent = count;
          }
        }, 30);
      });
    }
  }

  window.addEventListener('scroll', animateCounters);
  animateCounters();

  // 4. Scroll-Triggered Fade-In Animations for Cards
  const animatables = document.querySelectorAll('[data-animate]');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const delay = entry.target.getAttribute('data-delay') || 0;
        setTimeout(() => {
          entry.target.classList.add('animated');
        }, parseInt(delay));
        observer.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.12,
    rootMargin: '0px 0px -40px 0px'
  });

  animatables.forEach(el => observer.observe(el));


  const promptBtns = document.querySelectorAll('.prompt-btn');
  const appChatBody = document.getElementById('appChatBody');

  const eddieResponses = {
    sales: {
      question: "What are today's total sales?",
      html: `
        <div class="chat-msg msg-user">
          <p>What are today's total sales?</p>
        </div>
        <div class="chat-msg msg-eddie">
          <div class="eddie-msg-avatar">
            <img src="https://i.pinimg.com/736x/e2/74/46/e2744666c4a7277c4f743d26ab640a85.jpg" alt="Eddie Avatar" />
          </div>
          <div class="eddie-msg-content">
            <p><strong>Today's Sales Summary (Sep 6):</strong></p>
            <div class="chat-data-cards">
              <div class="c-card c-card-green">
                <span class="c-card-title">Total Revenue</span>
                <span class="c-card-val">₹1,48,500</span>
                <span class="c-card-sub text-green">+18% vs yesterday</span>
              </div>
              <div class="c-card c-card-blue">
                <span class="c-card-title">Invoices</span>
                <span class="c-card-val">124 Bills</span>
                <span class="c-card-sub">Avg ₹1,197/bill</span>
              </div>
            </div>
            <p class="chat-msg-footer">Top seller: <em>Aashirvaad Atta 10kg (42 units)</em>.</p>
          </div>
        </div>
      `
    },
    stock: {
      question: "Show items running low on stock",
      html: `
        <div class="chat-msg msg-user">
          <p>Show items running low on stock</p>
        </div>
        <div class="chat-msg msg-eddie">
          <div class="eddie-msg-avatar">
            <img src="https://i.pinimg.com/736x/e2/74/46/e2744666c4a7277c4f743d26ab640a85.jpg" alt="Eddie Avatar" />
          </div>
          <div class="eddie-msg-content">
            <p><strong>⚠️ Low Stock Inventory Alert (3 items):</strong></p>
            <div class="chat-data-cards">
              <div class="c-card c-card-yellow">
                <span class="c-card-title">Basmati Rice 5kg</span>
                <span class="c-card-val text-red">4 Bags Left</span>
                <span class="c-card-sub">Reorder limit: 10</span>
              </div>
              <div class="c-card c-card-yellow">
                <span class="c-card-title">Fortune Sunflower 1L</span>
                <span class="c-card-val text-red">2 Bottles Left</span>
                <span class="c-card-sub">Reorder limit: 15</span>
              </div>
            </div>
            <p class="chat-msg-footer">Would you like me to draft a Purchase Order for your distributor?</p>
          </div>
        </div>
      `
    },
    party: {
      question: "Who has pending dues > ₹20,000?",
      html: `
        <div class="chat-msg msg-user">
          <p>Who has pending dues > ₹20,000?</p>
        </div>
        <div class="chat-msg msg-eddie">
          <div class="eddie-msg-avatar">
            <img src="https://i.pinimg.com/736x/e2/74/46/e2744666c4a7277c4f743d26ab640a85.jpg" alt="Eddie Avatar" />
          </div>
          <div class="eddie-msg-content">
            <p><strong>💳 Outstanding Customer Khata Ledgers:</strong></p>
            <div class="chat-data-cards">
              <div class="c-card c-card-blue">
                <span class="c-card-title">Sri Laxmi Stores</span>
                <span class="c-card-val text-red">₹34,500</span>
                <span class="c-card-sub">Overdue: 12 days</span>
              </div>
              <div class="c-card c-card-blue">
                <span class="c-card-title">Balaji Traders</span>
                <span class="c-card-val text-red">₹22,800</span>
                <span class="c-card-sub">Overdue: 5 days</span>
              </div>
            </div>
            <p class="chat-msg-footer">Tap to send a WhatsApp payment link directly to these parties.</p>
          </div>
        </div>
      `
    },
    ppt: {
      question: "Generate PowerPoint presentation slide",
      html: `
        <div class="chat-msg msg-user">
          <p>Generate PowerPoint presentation slide</p>
        </div>
        <div class="chat-msg msg-eddie">
          <div class="eddie-msg-avatar">
            <img src="https://i.pinimg.com/736x/e2/74/46/e2744666c4a7277c4f743d26ab640a85.jpg" alt="Eddie Avatar" />
          </div>
          <div class="eddie-msg-content">
            <p><strong>📊 Monthly Store Report (.pptx) Ready!</strong></p>
            <div class="c-card c-card-green" style="margin: 10px 0;">
              <span class="c-card-title">September 2026 Executive Overview</span>
              <span class="c-card-val">Revenue: ₹42.8 Lakhs</span>
              <span class="c-card-sub text-green">Gross Profit: ₹8.4 Lakhs (19.6%)</span>
            </div>
            <button style="background:#0F172A; color:white; border:none; padding:8px 14px; border-radius:8px; font-weight:700; font-size:0.78rem; cursor:pointer; width:100%; display:flex; align-items:center; justify-content:center; gap:6px;">
              📥 Download Full PowerPoint File (.pptx)
            </button>
          </div>
        </div>
      `
    }
  };

  promptBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      promptBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const replyKey = btn.getAttribute('data-reply');
      if (eddieResponses[replyKey] && appChatBody) {
        appChatBody.style.opacity = '0';
        setTimeout(() => {
          appChatBody.innerHTML = eddieResponses[replyKey].html;
          appChatBody.style.opacity = '1';
        }, 150);
      }
    });
  });

  // 5. Contact Form Validation
  const contactForm = document.getElementById('contactForm');
  const submitBtn = document.getElementById('submitBtn');
  const formSuccess = document.getElementById('formSuccess');

  if (contactForm) {
    contactForm.addEventListener('submit', (e) => {
      e.preventDefault();

      let valid = true;

      const fullName = document.getElementById('fullName');
      const phone = document.getElementById('phone');
      const email = document.getElementById('email');
      const message = document.getElementById('message');

      document.getElementById('fullNameError').textContent = '';
      document.getElementById('phoneError').textContent = '';
      document.getElementById('emailError').textContent = '';
      document.getElementById('messageError').textContent = '';

      if (!fullName.value.trim()) {
        document.getElementById('fullNameError').textContent = 'Full name is required';
        valid = false;
      }

      if (!phone.value.trim() || phone.value.trim().length < 10) {
        document.getElementById('phoneError').textContent = 'Enter a valid 10-digit mobile number';
        valid = false;
      }

      if (!email.value.trim() || !email.value.includes('@')) {
        document.getElementById('emailError').textContent = 'Enter a valid email address';
        valid = false;
      }

      if (!message.value.trim()) {
        document.getElementById('messageError').textContent = 'Please enter a message';
        valid = false;
      }

      if (valid) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = 'Sending...';

        setTimeout(() => {
          contactForm.reset();
          submitBtn.disabled = false;
          submitBtn.innerHTML = `
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="22" x2="11" y1="2" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
            Submit Inquiry
          `;
          if (formSuccess) {
            formSuccess.classList.add('show');
            setTimeout(() => {
              formSuccess.classList.remove('show');
            }, 6000);
          }
        }, 1000);
      }
    });
  }

});
