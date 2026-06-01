(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** 占位卡片：避免 href="#" 跳转页顶；正式链接后去掉 is-placeholder */
  document.querySelectorAll("a.project-card.is-placeholder").forEach(function (el) {
    el.addEventListener("click", function (e) {
      e.preventDefault();
    });
  });

  /** 滚动显现 */
  var revealEls = document.querySelectorAll(".reveal");
  if (revealEls.length && !reduceMotion) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { root: null, rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    revealEls.forEach(function (el) {
      io.observe(el);
    });
  } else {
    revealEls.forEach(function (el) {
      el.classList.add("is-visible");
    });
  }

  var scroller = document.getElementById("projectScroller");
  var fill = document.getElementById("scrollProgressFill");
  var prevBtn = document.getElementById("sliderPrev");
  var nextBtn = document.getElementById("sliderNext");
  var bgLayer = document.getElementById("bgLayer");

  function scrollProgress() {
    if (!scroller || !fill) return;
    var max = scroller.scrollWidth - scroller.clientWidth;
    var pct = max <= 0 ? 100 : (scroller.scrollLeft / max) * 100;
    fill.style.width = Math.min(100, Math.max(0, pct)) + "%";
  }

  if (scroller && fill) {
    scroller.addEventListener("scroll", scrollProgress, { passive: true });
    window.addEventListener("resize", scrollProgress, { passive: true });
    scrollProgress();
  }

  function getStep() {
    if (!scroller) return 0;
    var card = scroller.querySelector(".project-card");
    if (!card) return scroller.clientWidth * 0.85;
    var gap = parseFloat(getComputedStyle(scroller.querySelector(".projects-track")).gap) || 16;
    return card.getBoundingClientRect().width + gap;
  }

  function slide(dir) {
    if (!scroller) return;
    scroller.scrollBy({ left: dir * getStep(), behavior: reduceMotion ? "auto" : "smooth" });
  }

  if (prevBtn) prevBtn.addEventListener("click", function () { slide(-1); });
  if (nextBtn) nextBtn.addEventListener("click", function () { slide(1); });

  var projectsSection = scroller ? scroller.closest(".projects-section") : null;
  var projectsBleed = projectsSection ? projectsSection.querySelector(".projects-bleed") : null;
  var wheelCooldownMs = 7000;
  var manualCooldownUntil = 0;

  function bumpManualNavCooldown() {
    manualCooldownUntil = Date.now() + wheelCooldownMs;
  }

  if (prevBtn) prevBtn.addEventListener("click", bumpManualNavCooldown);
  if (nextBtn) nextBtn.addEventListener("click", bumpManualNavCooldown);

  /** 项目横向自动轮播（系统减弱动效时仍轮播，仅去掉光晕类） */
  if (scroller && projectsSection) {
    var autoDelayMs = 5200;
    var firstDelayMs = 2600;
    var hoverLeaveMs = 380;
    var hoverGraceMs = 5500;
    var autoTimer = null;
    var bleedHovered = false;
    var focusInsideSection = false;
    var sectionInView = false;
    var bleedHoverTimer = null;
    var hoverIgnoreUntil = 0;
    var pointerHasMoved = false;

    window.addEventListener(
      "mousemove",
      function () {
        pointerHasMoved = true;
      },
      { once: true, passive: true }
    );

    function manualCooldownActive() {
      return Date.now() < manualCooldownUntil;
    }

    function pointerHoverBlocksAutoplay() {
      if (Date.now() < hoverIgnoreUntil) return false;
      if (!pointerHasMoved) return false;
      return bleedHovered;
    }

    function isCarouselPaused() {
      return (
        focusInsideSection ||
        pointerHoverBlocksAutoplay() ||
        manualCooldownActive() ||
        document.hidden ||
        !sectionInView
      );
    }

    function setAutoplayMotion(on) {
      projectsSection.classList.toggle("is-projects-autoplay", !!on && !reduceMotion);
    }

    function scrollBehavior() {
      return reduceMotion ? "auto" : "smooth";
    }

    function scheduleNextTick(delay) {
      clearTimeout(autoTimer);
      autoTimer = setTimeout(tickCarousel, delay);
    }

    function tickCarousel() {
      if (!scroller) return;
      var max = scroller.scrollWidth - scroller.clientWidth;
      if (max <= 0) {
        setAutoplayMotion(false);
        scheduleNextTick(autoDelayMs);
        return;
      }
      if (isCarouselPaused()) {
        setAutoplayMotion(false);
        scheduleNextTick(autoDelayMs);
        return;
      }
      setAutoplayMotion(true);
      var step = getStep();
      var left = scroller.scrollLeft;
      var behave = scrollBehavior();
      if (left >= max - 4) {
        scroller.scrollTo({ left: 0, behavior: behave });
      } else {
        scroller.scrollBy({ left: step, behavior: behave });
      }
      scheduleNextTick(autoDelayMs);
    }

    if (projectsBleed) {
      projectsBleed.addEventListener("mouseenter", function () {
        clearTimeout(bleedHoverTimer);
        bleedHovered = true;
      });
      projectsBleed.addEventListener("mouseleave", function () {
        clearTimeout(bleedHoverTimer);
        bleedHoverTimer = setTimeout(function () {
          bleedHovered = false;
        }, hoverLeaveMs);
      });
    }

    projectsSection.addEventListener("focusin", function () {
      focusInsideSection = true;
    });
    projectsSection.addEventListener("focusout", function (e) {
      if (e.relatedTarget && projectsSection.contains(e.relatedTarget)) return;
      requestAnimationFrame(function () {
        focusInsideSection = projectsSection.contains(document.activeElement);
      });
    });

    scroller.addEventListener(
      "wheel",
      function () {
        bumpManualNavCooldown();
      },
      { passive: true }
    );

    scroller.addEventListener(
      "touchstart",
      function () {
        bumpManualNavCooldown();
      },
      { passive: true }
    );

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) setAutoplayMotion(false);
    });

    var ioCarousel = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          sectionInView = entry.isIntersecting;
          if (!sectionInView) {
            setAutoplayMotion(false);
          } else {
            hoverIgnoreUntil = Date.now() + hoverGraceMs;
          }
        });
      },
      { root: null, rootMargin: "0px 0px 8% 0px", threshold: 0 }
    );
    ioCarousel.observe(projectsSection);

    requestAnimationFrame(function () {
      var r = projectsSection.getBoundingClientRect();
      var vh = window.innerHeight || document.documentElement.clientHeight || 0;
      if (vh > 0 && r.top < vh && r.bottom > 0) {
        sectionInView = true;
        hoverIgnoreUntil = Date.now() + hoverGraceMs;
      }
    });

    scheduleNextTick(firstDelayMs);
  }

  /** 在滑动区域内，纵滚转为横滑 */
  if (scroller && !reduceMotion) {
    scroller.addEventListener(
      "wheel",
      function (e) {
        var max = scroller.scrollWidth - scroller.clientWidth;
        if (max <= 0) return;
        var dx = e.deltaX;
        var dy = e.deltaY;
        if (Math.abs(dx) >= Math.abs(dy)) return;
        var atStart = scroller.scrollLeft <= 0;
        var atEnd = scroller.scrollLeft >= max - 1;
        if ((atStart && dy < 0) || (atEnd && dy > 0)) return;
        e.preventDefault();
        scroller.scrollLeft += dy;
      },
      { passive: false }
    );
  }

  /** 背景轻视差 */
  if (bgLayer && !reduceMotion) {
    var ticking = false;
    function parallax() {
      var y = window.scrollY || 0;
      bgLayer.style.transform = "translate3d(0, " + (y * 0.04) + "px, 0)";
      ticking = false;
    }
    window.addEventListener(
      "scroll",
      function () {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(parallax);
        }
      },
      { passive: true }
    );
    parallax();
  }
})();
