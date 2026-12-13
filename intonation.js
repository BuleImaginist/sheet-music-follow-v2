/* A round has one tuning offset. Never re-tune each note to the singer. */
(function () {
  'use strict';
  const median = values => {
    const sorted = [...values].sort((a,b) => a-b);
    const i = sorted.length >> 1;
    return sorted.length % 2 ? sorted[i] : (sorted[i-1]+sorted[i])/2;
  };
  const inOctave = cents => ((cents + 600) % 1200 + 1200) % 1200 - 600;
  const tolerance = 60;

  class Melody {
    // Missing notes and broken intervals earn no points. The full scope
    // stays in the denominator. Used unchanged by the browser and server.
    static grade(cents, mode = 'relative') {
      const credit = e => Math.min(1, Math.max(0, (100-Math.abs(e))/80));
      let notes=0, pairs=0, valid=0;
      cents.forEach((c,i) => {
        if (c == null) return;
        notes += credit(c);
        valid++;
        if (i && cents[i-1]!=null) {
          const delta=c-cents[i-1];
          pairs += credit(mode==='octave' ? inOctave(delta) : delta);
        }
      });
      const n=cents.length;
      const pitch=n ? (n===1 ? 100 : 80)*notes/n : 0;
      const interval=n>1 ? 20*pairs/(n-1) : 0;
      return {score:Math.round(pitch+interval),valid,pitch,interval};
    }

    constructor(mode = 'relative') {
      this.mode = mode;
      this.offset = mode === 'relative' ? null : 0;
      this.records = new Map();
      this.anchor = [];
    }

    // The first stable sustained sound sets the key in self-paced practice.
    // An uninterrupted window is required, including after a change of target.
    anchorWait(index, diff, now) {
      if (this.offset !== null) return;
      const first = this.anchor[0], last = this.anchor[this.anchor.length-1];
      if (first && (first.index !== index || now-last.now > 90 || Math.abs(diff-first.diff)>45)) {
        this.anchor = [];
      }
      this.anchor.push({index, diff, now});
      if (this.anchor.length >= 4 && now-this.anchor[0].now >= 100) {
        this.offset = Math.round(median(this.anchor.map(a => a.diff)));
        this.anchor = [];
      }
    }

    record(target, diff, wait) {
      let rec = this.records.get(target.index);
      if (!rec) {
        rec = {...target, samples:[]};
        this.records.set(target.index, rec);
      }
      rec.samples.push(diff);
      if (wait && rec.samples.length > 60) rec.samples.shift();
      // One vote per note. A long held note must not outweigh two shorter notes.
      if (this.offset === null && !wait && rec.samples.length === 5) {
        const initial = [...this.records.values()].filter(r => r.samples.length >= 3);
        if (initial.length >= 3) {
          this.offset = Math.round(median(initial.slice(0,3).map(r => median(r.samples))));
        }
      }
    }

    error(diff, offset = this.offset) {
      if (offset === null) return null;
      return Math.round(this.mode === 'octave' ? inOctave(diff) : diff - offset);
    }

    result() {
      const valid = [...this.records.values()].filter(r => r.samples.length >= 3);
      if (!valid.length || (this.mode === 'relative' && valid.length < 2)) return null;
      // Short excerpts may end before a third note. Anchor to the first, so
      // a wrong second note cannot pull both errors inside the tolerance.
      const offset = this.offset ?? Math.round(valid.length < 3
        ? median(valid[0].samples) : median(valid.slice(0,3).map(r => median(r.samples))));
      const notes = valid.sort((a,b) => a.index-b.index).map(r => {
        const samples = r.samples.map(v => this.error(v,offset));
        const cents = Math.round(median(samples));
        return {...r, cents, ok:Math.abs(cents)<=tolerance};
      });
      const intervals = [];
      for (let i=1; i<notes.length; i++) {
        const a=notes[i-1], b=notes[i];
        if (a.index+1 !== b.index) continue;
        const error = this.error(b.cents-a.cents,0);
        intervals.push({from:a.index, to:b.index, bar:b.bar, error, ok:Math.abs(error)<=tolerance});
      }
      return {notes, offset, intervals};
    }
  }
  if (typeof module !== 'undefined') module.exports = Melody;
  else window.Melody = Melody;
})();
