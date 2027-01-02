import { describe, expect, it, vi } from 'vitest';
import { Model } from '@expressive/mvc';

import { Frame, loop } from './frame';

/** Manual scheduler - collects the pending step so a test can drive it. */
function scheduler() {
  let next: ((time: number) => void) | undefined;

  return {
    schedule(step: (time: number) => void) {
      next = step;
    },
    advance(time: number) {
      const step = next;
      next = undefined;
      step!(time);
    },
    get pending() {
      return next !== undefined;
    }
  };
}

describe('Frame', () => {
  it('will run handlers with delta and elapsed', () => {
    const frame = Frame.new();
    const seen: [number, number][] = [];

    frame.each((delta, elapsed) => seen.push([delta, elapsed]));

    frame.tick(0.5);
    frame.tick(0.25);

    expect(seen).toEqual([
      [0.5, 0.5],
      [0.25, 0.75]
    ]);
  });

  it('will stop a handler', () => {
    const frame = Frame.new();
    const handler = vi.fn();
    const stop = frame.each(handler);

    frame.tick(1);
    stop();
    frame.tick(1);

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('will not dispatch an update per frame', async () => {
    const frame = Frame.new();
    const handler = vi.fn();

    frame.each(handler);
    frame.tick(1);

    await expect(frame).not.toHaveUpdated();
    expect(handler).toHaveBeenCalled();
  });

  it('will stop a handler with the model whose new() added it', () => {
    const frame = Frame.new();
    const handler = vi.fn();

    class Test extends Model {
      protected new() {
        frame.each(handler);
      }
    }

    const test = Test.new();

    frame.tick(1);
    test.set(null);
    frame.tick(1);

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])('will stop a handler with the effect it was added in, returned: %s', async (returned) => {
    const frame = Frame.new();
    const handler = vi.fn();

    class Test extends Model {
      on = true;
      count = 0;
    }

    const test = Test.new();

    test.get(({ on, count }) => {
      if (!on) return;

      const stop = frame.each(() => handler(count));

      if (returned) return stop;
    });

    frame.tick(1);
    test.count = 1;
    await expect(test).toHaveUpdated('count');
    frame.tick(1);

    test.on = false;
    await expect(test).toHaveUpdated('on');
    frame.tick(1);

    expect(handler.mock.calls).toEqual([[0], [1]]);
  });

  it('will not rerun the effect a handler was added in', async () => {
    const effect = vi.fn();
    const handler = vi.fn();

    class Test extends Model {
      frame = new Frame();
    }

    const test = Test.new();

    test.get(({ frame }) => {
      effect();
      frame.each(handler);
    });

    test.frame.tick(1);
    await expect(test).not.toHaveUpdated();
    test.frame.tick(1);

    expect(effect).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('will drop its handlers when destroyed', () => {
    const frame = Frame.new();
    const handler = vi.fn();
    const stop = frame.each(handler);

    frame.set(null);
    frame.tick(1);
    stop();

    expect(handler).not.toHaveBeenCalled();
  });
});

describe('loop', () => {
  it('will drive a frame from a scheduler', () => {
    const clock = scheduler();
    const frame = Frame.new();
    const seen: number[] = [];

    frame.each((delta) => seen.push(delta));

    loop(frame, clock.schedule);

    clock.advance(1000);
    clock.advance(1050);

    expect(seen).toEqual([0, 0.05]);
  });

  it('will cap a step after a long gap', () => {
    const clock = scheduler();
    const frame = Frame.new();
    const seen: number[] = [];

    frame.each((delta) => seen.push(delta));

    loop(frame, clock.schedule);

    clock.advance(1000);
    clock.advance(61000);

    expect(seen).toEqual([0, 0.1]);
  });

  it('will stop scheduling', () => {
    const clock = scheduler();
    const frame = Frame.new();
    const handler = vi.fn();

    frame.each(handler);

    const stop = loop(frame, clock.schedule);

    clock.advance(1000);
    stop();
    clock.advance(2000);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(clock.pending).toBe(false);
  });
});
