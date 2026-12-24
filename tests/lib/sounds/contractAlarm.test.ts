import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	CONTRACT_ALARM_SILENCED_KEY,
	forcePlayContractAlarm,
	getContractAlarmSnapshot,
	isContractAlarmBlocked,
	isForcedContractAlarm,
	playContractAlarm,
	resetContractAlarmForTests,
	silenceContractAlarm,
	stopContractAlarm,
	suppressContractAlarm,
} from "@/lib/sounds/contractAlarm";

class FakeAudio {
	src: string;
	loop = false;
	volume = 1;
	paused = true;
	currentTime = 0;
	constructor(src = "") {
		this.src = src;
	}
	play() {
		this.paused = false;
		return Promise.resolve();
	}
	pause() {
		this.paused = true;
	}
	addEventListener() {}
	removeEventListener() {}
}

describe("contractAlarm singleton", () => {
	beforeEach(() => {
		vi.stubGlobal("Audio", FakeAudio as unknown as typeof Audio);
		resetContractAlarmForTests();
	});

	afterEach(() => {
		resetContractAlarmForTests();
		vi.unstubAllGlobals();
	});

	it("does not play after suppress", async () => {
		suppressContractAlarm();
		expect(isContractAlarmBlocked()).toBe(true);
		await playContractAlarm();
		expect(isContractAlarmBlocked()).toBe(true);
	});

	it("silence writes localStorage and blocks playback", async () => {
		silenceContractAlarm(60_000);
		expect(localStorage.getItem(CONTRACT_ALARM_SILENCED_KEY)).toBeTruthy();
		expect(isContractAlarmBlocked()).toBe(true);
		await playContractAlarm();
		stopContractAlarm();
	});

	it("ignores a click-event duration and still stores a future silence time", () => {
		const before = Date.now();
		silenceContractAlarm({} as unknown as number);
		const raw = localStorage.getItem(CONTRACT_ALARM_SILENCED_KEY);
		expect(raw).toMatch(/^\d+$/);
		expect(Number(raw)).toBeGreaterThan(before + 60_000);
		expect(isContractAlarmBlocked()).toBe(true);
	});

	it("clears a corrupted silence timestamp instead of treating it as active", () => {
		localStorage.setItem(
			CONTRACT_ALARM_SILENCED_KEY,
			`${Date.now()}[object Object]`,
		);
		expect(isContractAlarmBlocked()).toBe(false);
		expect(localStorage.getItem(CONTRACT_ALARM_SILENCED_KEY)).toBeNull();
	});

	it("forcePlay clears suppress and starts playback", async () => {
		suppressContractAlarm();
		expect(isContractAlarmBlocked()).toBe(true);
		await forcePlayContractAlarm();
		expect(isContractAlarmBlocked()).toBe(false);
		expect(isForcedContractAlarm()).toBe(true);
		expect(getContractAlarmSnapshot().playing).toBe(true);
	});

	it("pauses again if play finishes after mute", async () => {
		let finishPlay: (() => void) | undefined;
		class SlowAudio extends FakeAudio {
			play() {
				this.paused = false;
				return new Promise<void>((resolve) => {
					finishPlay = resolve;
				});
			}
		}
		vi.stubGlobal("Audio", SlowAudio as unknown as typeof Audio);
		resetContractAlarmForTests();

		const pending = playContractAlarm();
		silenceContractAlarm(60_000);
		finishPlay?.();
		await pending;

		expect(isContractAlarmBlocked()).toBe(true);
		expect(getContractAlarmSnapshot().playing).toBe(false);
	});

	it("mute also stops a leftover alarm audio from a previous module load", () => {
		const leftover = new FakeAudio(
			"/assets/sounds/alarm-clock-digital-bell-ringing-brukowskij-1-1-00-04.mp3",
		);
		leftover.paused = false;
		(
			window as Window & { __caalmContractAlarmAudios?: FakeAudio[] }
		).__caalmContractAlarmAudios = [leftover];

		silenceContractAlarm(60_000);

		expect(leftover.paused).toBe(true);
		expect(getContractAlarmSnapshot().playing).toBe(false);
	});
});
