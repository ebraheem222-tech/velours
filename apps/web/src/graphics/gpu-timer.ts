/*
 * The graphics card's own time for a picture, from WebGL2 timer queries
 * (EXT_disjoint_timer_query_webgl2). Answers arrive a few pictures later and are read without
 * waiting: asking for one that is not ready would make the page wait for the card. When the card
 * was interrupted (a "disjoint" event: power saving, another program) the answers are thrown away.
 * Browsers that do not offer the extension get no timer, and the frame budget then reports the
 * cause of late pictures as unknown.
 */

interface TimerExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

export class GpuTimer {
  private readonly free: WebGLQuery[] = [];
  private readonly pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly ext: TimerExtension,
  ) {}

  /** A timer for this context, or null where the browser offers none. */
  static create(gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined): GpuTimer | null {
    if (!gl || typeof WebGL2RenderingContext === "undefined" || !(gl instanceof WebGL2RenderingContext)) return null;
    const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExtension | null;
    return ext ? new GpuTimer(gl, ext) : null;
  }

  /** Starts timing (nothing happens if a timing is already running). */
  begin(): void {
    if (this.active || this.pending.length > 8) return;
    const q = this.free.pop() ?? this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  end(): void {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  /** The timings that have arrived, oldest first, in milliseconds. */
  poll(): number[] {
    const out: number[] = [];
    const disjoint = Boolean(this.gl.getParameter(this.ext.GPU_DISJOINT_EXT));
    while (this.pending.length) {
      const q = this.pending[0]!;
      if (!disjoint && !this.gl.getQueryParameter(q, this.gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!disjoint) out.push(Number(this.gl.getQueryParameter(q, this.gl.QUERY_RESULT)) / 1e6);
      this.free.push(q);
    }
    return out;
  }

  dispose(): void {
    if (this.active) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    for (const q of [...this.free, ...this.pending, ...(this.active ? [this.active] : [])]) this.gl.deleteQuery(q);
    this.free.length = 0;
    this.pending.length = 0;
    this.active = null;
  }
}
