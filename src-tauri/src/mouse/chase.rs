// Integrate the window and the animation from the same clock. Distances and
// velocities are in small-pet heights, independent of the monitor's DPI.
use super::{destination, Area, Point, Serialize, H, W};

#[derive(Clone, Copy, Serialize, Debug)]
pub struct Motion {
    pub flight: f64,
    pub landing: bool,
    pub lean: f64,
    pub direction: f64,
    pub speed: f64,
    pub returning: bool,
    pub done: bool,
}

pub struct Chase {
    pub at: Point,
    velocity: Point,
    last_input: Point,
    right: bool,
    temporary: bool,
    still: f64,
    input_speed: f64,
    behind: f64,
    airborne: f64,
    settle: f64,
    home_time: f64,
    motion: Motion,
}

impl Chase {
    pub fn new(at: Point, pointer: Point, temporary: bool, copter: bool) -> Self {
        Self {
            at,
            velocity: Point { x: 0., y: 0. },
            last_input: pointer,
            right: at.x + W / 2. >= pointer.x,
            temporary,
            still: 0.,
            input_speed: 0.,
            behind: 0.,
            airborne: 0.,
            settle: 0.,
            home_time: 0.,
            motion: Motion {
                flight: if copter { 0.01 } else { 0. },
                landing: false,
                lean: 0.,
                direction: 1.,
                speed: 0.,
                returning: false,
                done: false,
            },
        }
    }

    pub fn rescale(&mut self, factor: f64) {
        self.at = self.at.scaled(factor);
        self.last_input = self.last_input.scaled(factor);
    }

    pub fn step(
        &mut self,
        screen: Area,
        pointer: Point,
        buttons: u32,
        home: Point,
        dt: f64,
    ) -> Motion {
        let m = &mut self.motion;
        let moved = (pointer.x - self.last_input.x).hypot(pointer.y - self.last_input.y);
        if moved > 2. || buttons != 0 {
            self.input_speed = moved / (self.still + dt).max(0.001);
            self.still = 0.;
            self.last_input = pointer;
        } else {
            self.still += dt;
        }
        if self.temporary && self.still >= 6. {
            m.returning = true;
        }
        let goal = if m.returning {
            self.home_time += dt;
            // Restore on the original monitor even if the current screen changed.
            if !screen.contains(home) || self.home_time > 3. {
                m.done = true;
                return *m;
            }
            screen.fit(home, W, H)
        } else {
            // Let the pointer pass the pet before changing sides. Small reversals
            // and edge clamping must not send it bouncing across the pointer.
            let dx = pointer.x - (self.at.x + W / 2.);
            if dx.abs() > W * 0.85 {
                self.right = dx < 0.;
            }
            destination(screen, pointer, &mut self.right)
        };
        let gap = (goal.x - self.at.x).hypot(goal.y - self.at.y) / H;
        if gap > 1.5 {
            self.behind += dt;
        } else {
            self.behind = 0.;
        }
        if buttons == 0 && (gap > 3. || self.behind >= 0.30 || (m.returning && gap > 1.5)) {
            if m.flight == 0. || m.landing {
                self.airborne = 0.;
                m.landing = false;
                m.flight = m.flight.max(0.001);
            }
        }
        if m.flight > 0. {
            self.airborne += dt;
            if gap < 0.97 && (self.input_speed < 90. || self.still > 0.05 || m.returning) {
                self.settle += dt;
            } else {
                self.settle = 0.;
            }
            if self.airborne >= 0.8 && self.settle >= 0.40 {
                m.landing = true;
            }
            if m.landing {
                m.flight = (m.flight - dt / 0.38).max(0.);
            } else {
                m.flight = (m.flight + dt / 0.32).min(1.);
            }
        }
        // A horizontal flick must lift off even with a perfectly level cursor.
        let lift = ((m.flight - 0.42) / 0.58).clamp(0., 1.);
        let loft = lift * lift * (3. - 2. * lift);
        let target = screen.fit(
            Point {
                x: goal.x,
                y: goal.y - H * loft * (0.69 + 0.045 * (self.airborne * 6.).sin()),
            },
            W,
            H,
        );
        let cap = if m.returning { 28. } else { 6.4 + loft * 19. };
        // Bounded substeps keep the spring stable on a late WebView frame.
        let mut remaining = dt.min(0.12);
        while remaining > 0. {
            let h = remaining.min(1. / 120.);
            remaining -= h;
            let dx = (target.x - self.at.x) / H;
            let dy = (target.y - self.at.y) / H;
            let gain = (cap / dx.hypot(dy).max(0.001)).min(12.);
            let mix = 1. - (-h * (27. - loft * 13.)).exp();
            self.velocity.x += (dx * gain - self.velocity.x) * mix;
            self.velocity.y += (dy * gain - self.velocity.y) * mix;
            let next = Point {
                x: self.at.x + h * H * self.velocity.x,
                y: self.at.y + h * H * self.velocity.y,
            };
            self.at = screen.fit(next, W, H);
            if next.x != self.at.x {
                self.velocity.x = 0.;
            }
            if next.y != self.at.y {
                self.velocity.y = 0.;
            }
        }
        if self.velocity.x.abs() > 0.45 {
            m.direction = self.velocity.x.signum();
        }
        m.speed = self.velocity.x.hypot(self.velocity.y);
        let lean =
            (self.velocity.x.abs() / 13. - (m.speed - gap * 10.).max(0.) / 9.).clamp(-0.8, 1.);
        m.lean += (lean - m.lean) * (1. - (-dt * 12.).exp());
        if m.returning && gap < 0.03 && m.flight == 0. {
            m.done = true;
        }
        *m
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const SCREEN: Area = Area {
        left: 0.,
        top: 0.,
        right: 1920.,
        bottom: 1080.,
    };
    const HOME: Point = Point {
        x: 414.,
        y: 500. - H * 0.42,
    };
    const START: Point = Point { x: 400., y: 500. };
    const FAR: Point = Point { x: 1600., y: 500. };
    const DT: f64 = 1. / 60.;
    #[test]
    fn switching_scale_preserves_pointer_and_returns_to_the_original_screen() {
        let mut chase = Chase::new(HOME, START, true, false);
        let next = Area {
            left: 960.,
            top: 0.,
            right: 2880.,
            bottom: 1080.,
        };
        chase.rescale(0.5);
        assert_eq!(chase.at.x, HOME.x * 0.5);
        let pointer = START.scaled(0.5);
        let home = HOME.scaled(0.5);
        chase.step(next, pointer, 0, home, DT);
        assert_eq!(chase.input_speed, 0.);
        let motion = chase.step(next, pointer, 0, home, 6.);
        assert!(motion.returning && motion.done);
    }

    #[test]
    fn horizontal_flick_lifts_then_lands_and_settles() {
        for hz in [30, 60, 120] {
            let mut chase = Chase::new(HOME, START, true, false);
            let mut high = HOME.y;
            let mut landed = false;
            let mut cruise = false;
            for i in 0..hz * 3 {
                let m = chase.step(SCREEN, FAR, 0, HOME, 1. / hz as f64);
                high = high.min(chase.at.y);
                if i < hz * 3 / 4 {
                    assert!(m.flight > 0. && !m.landing);
                }
                if m.flight == 1. {
                    cruise = true;
                }
                if cruise && m.flight == 0. {
                    landed = true;
                }
                assert!(!m.done);
            }
            assert!(landed && high < HOME.y - H * 0.6);
            assert!((chase.at.y - HOME.y).abs() < 0.4);
            assert!((chase.at.x - (FAR.x - W - 14.)).abs() < 0.4);
        }
    }
    #[test]
    fn slow_drag_and_short_fast_jitter_do_not_take_off() {
        let mut chase = Chase::new(HOME, START, false, false);
        for i in 0..180 {
            let p = Point {
                x: 400. + i as f64 * 3.,
                y: 500.,
            };
            let m = chase.step(SCREEN, p, 0, HOME, DT);
            assert_eq!(m.flight, 0.);
        }
        assert_eq!(chase.step(SCREEN, FAR, 1, HOME, DT).flight, 0.);
        let mut chase = Chase::new(HOME, START, false, false);
        for i in 0..360 {
            let p = Point {
                x: 400. + (i % 2) as f64 * 40.,
                y: 500.,
            };
            assert_eq!(chase.step(SCREEN, p, 0, HOME, DT).flight, 0.);
        }
    }
    #[test]
    fn sustained_gap_and_pocket_take_off_without_a_single_large_flick() {
        let mut chase = Chase::new(HOME, START, false, false);
        for _ in 0..20 {
            let p = Point {
                x: chase.at.x + W + 14. + H * 1.85,
                y: 500.,
            };
            chase.step(SCREEN, p, 0, HOME, DT);
        }
        assert!(chase.motion.flight > 0.);
        let mut prize = Chase::new(HOME, START, true, true);
        assert!(prize.step(SCREEN, START, 0, HOME, DT).flight > 0.);
    }
    #[test]
    fn only_gesture_sessions_return_and_input_extends_their_stay() {
        for temporary in [false, true] {
            let mut chase = Chase::new(HOME, START, temporary, false);
            for i in 0..60 * 16 {
                let m = chase.step(SCREEN, FAR, if i == 300 { 1 } else { 0 }, HOME, DT);
                if i < 650 || !temporary {
                    assert!(!m.returning && !m.done);
                }
                if m.done {
                    break;
                }
            }
            assert_eq!(chase.motion.done, temporary);
            if temporary {
                assert!((chase.at.x - HOME.x).abs() < 4.);
            }
        }
    }
    #[test]
    fn slowing_to_a_walk_lands_without_requiring_a_complete_stop() {
        let mut chase = Chase::new(HOME, START, true, false);
        for i in 0..180 {
            let point = Point {
                x: FAR.x - i as f64,
                y: FAR.y,
            };
            let m = chase.step(SCREEN, point, 0, HOME, DT);
            if i == 30 {
                assert_eq!(m.flight, 1.);
            }
        }
        assert_eq!(chase.motion.flight, 0.);
        assert!(!chase.motion.returning);
    }
    #[test]
    fn reversals_stay_on_screen_and_do_not_cut_the_rotor() {
        let mut chase = Chase::new(HOME, START, true, false);
        for i in 0..200 {
            let p = if i % 50 < 25 {
                Point { x: 1920., y: 0. }
            } else {
                Point { x: 0., y: 1080. }
            };
            let m = chase.step(SCREEN, p, 0, HOME, if i == 15 { 0.6 } else { DT });
            assert!(m.flight > 0.);
            assert!((0.0..=1920. - W).contains(&chase.at.x));
            assert!((0.0..=1080. - H).contains(&chase.at.y));
        }
    }
}
