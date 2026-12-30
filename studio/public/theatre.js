// Doll TV Studio: theatre mode. The Watch button fills the screen with the stage and plays
// the show being worked on from the start, with nothing else in the way.
(function () {
  Object.assign(App, {
    watch() {
      const show = this.lib.shows[this.workingShow()];
      if (!show) return this.oops('Open a show first, then press Watch.');
      if (!show.scenes.some((id) => this.lib.scenes[id])) return this.oops('This show has no scenes yet.');
      this.beforeWatch = this.view ? { kind: this.view.kind, id: this.view.id } : null;
      this.open('shows', show.id);
      document.body.classList.add('theatre');
      const el = document.documentElement;
      if (el.requestFullscreen) el.requestFullscreen().catch(() => {});   // not every tablet allows it; the stage still fills the page
      this.watchAgain();
    },

    watchAgain() {
      $('theatreEnd').hidden = true;
      if (this.editor && this.editor.play) this.editor.play();
      clearInterval(this.watchTimer);
      this.watchTimer = setInterval(() => {
        if (this.player.playing) return;
        clearInterval(this.watchTimer);
        if (document.body.classList.contains('theatre')) $('theatreEnd').hidden = false;
      }, 300);
    },

    unwatch() {
      if (!document.body.classList.contains('theatre')) return;
      clearInterval(this.watchTimer);
      document.body.classList.remove('theatre');
      $('theatreEnd').hidden = true;
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      if (this.editor && this.editor.stop) this.editor.stop();
      const b = this.beforeWatch;
      if (b && this.lib[b.kind] && this.lib[b.kind][b.id]) this.open(b.kind, b.id);
    },
  });

  $('watch').onclick = () => App.watch();
  $('theatreClose').onclick = () => App.unwatch();
  $('theatreDone').onclick = () => App.unwatch();
  $('theatreAgain').onclick = () => App.watchAgain();
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') App.unwatch(); });
  // leaving full screen with the tablet's own gesture also leaves the theatre
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) App.unwatch(); });
})();
