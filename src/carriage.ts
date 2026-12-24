// Where the carriage built in 3D (room.ts) puts its seats, its camera, its light and the small things on its wall: pure, `npm test`.
// Units: the wall is the plane z = 0 and fills the screen exactly, x in [0, aspect], y in [0, 1] from the bottom,
// z towards the viewer. The window is 75 cm high, so it gives the metre the seats are built in.

export type Win = { x: number; y: number; z: number; w: number };   // fractions of the screen, y up
export interface Seat {
  x: number;          // its backrest's back, on the wall
  y0: number;         // its foot
  scale: number;      // a metre of the seat, in wall units
  dir: 1 | -1;        // which way it faces: 1 to the right
  handle: boolean;    // the grab handle on its headrest: the seats in front of the window
}
export interface Plan {
  m: number;                                  // a metre, in wall units
  floorY: number;                             // the floor, under the wall
  cx: number;                                 // the window's centre
  seats: Seat[];
  eye: [x: number, y: number, d: number];     // the camera, in front of the wall's centre
  strip: [y: number, z: number];              // the light that runs along the carriage under the rack (the ceiling's, with no rack)
  joints: number[];                           // the moulded wall panels' vertical joints
  hammer: [x: number, y: number] | null;      // the emergency hammer, between the window and the seat: only with room there
  bin: [x: number, y: number] | null;         // the bin's lid under the window: only where no text is laid over it
  rack: number | null;                        // the luggage rack's height, or none where it would be cut by the top edge
  luggage: { suitcase: number | null; bag: number } | null;   // the centres of the cabin case and the weekend bag on it, only where they fit whole
}

export const ARMREST = .68;   // the armrest's height in a seat's metres (room.ts builds it there)
const HEAD = 1.29;             // the top of its headrest

// where a point of the carriage lands on the screen, its height and how far it stands off the wall (the eye below)
const seen = (y: number, z: number) => .5 + (y - .5)*1.7/(1.7 - z);
// the rack 1.72 m over the floor, 36 cm deep; the case on it 19 cm high to its handle, 31 cm out. Either whole under
// the screen's top edge or not at all: a phone held sideways has no wall over its window, and a cut rack reads as
// pieces left half drawn
function rack(floorY: number, m: number){
  const rf = floorY + 1.72*m;
  if(seen(rf, .36*m) >= .99) return { rack: null, fits: false };
  return { rack: rf, fits: seen(rf + .19*m, .31*m) < .99 };
}

// A wide screen: a bay of two seats facing each other either side of the window, each backed by the next bay's seat.
// A phone (Àlex, 07-11): our seat alone, close up and in profile at the window's lower-left corner, a fixed size on
// the screen, cut by the bottom edge below its armrest (its base would show how little there is under it), with the
// back of the next bay's seat behind it, partly off the left edge
// board: half the width of the departures' board that hangs between the seats (23-12), 0 with none
export function plan(A: number, win: Win, wide: boolean, board = 0): Plan {
  const m = (win.w - win.y)/.75, floorY = win.y - .9*m, cx = (win.x + win.z)/2*A;
  const eye: Plan['eye'] = [A/2, .5, 1.7], { rack: rf, fits } = rack(floorY, m);
  const strip: Plan['strip'] = rf === null ? [floorY + 2.2*m, .5*m] : [rf - .012*m, .15*m];
  // the panel round the window and the next bays' beyond it; a joint too near the screen's edge would read as a crack,
  // and on a phone on its side it would run behind the board
  const joints = (wide ? [-2.52, -.84, .84, 2.52] : [-2.52, 2.52]).map(k => cx + k*m);
  if(wide){
    const seats: Seat[] = [];
    // close to the window and a hair low, where Àlex placed them on the canvas (08-11), or as far back as their armrests
    // (.31 m) need to clear the board (23-12), as long as they stay on the screen
    const off = Math.max(.81*m, Math.min(board + .31*m, A/2 - .14));
    for(const s of [-1, 1] as const){
      seats.push({ x: cx + s*off, y0: floorY - .008*m, scale: m, dir: (-s) as 1 | -1, handle: true });
      seats.push({ x: cx + s*(off + .17*m), y0: floorY - .008*m, scale: m, dir: s, handle: false });
    }
    return { m, floorY, cx, seats, eye, strip, joints, rack: rf,
      // between the name's board and the ticket, both to be seen whole (22-12)
      luggage: fits ? { suitcase: .533*A, bag: .533*A + .405*m } : null,
      hammer: [cx + ((win.z - win.x)*A/2/m + .16)*m, win.w - .17*m], bin: [cx, win.y - .355*m] };
  }
  // (22-12: the new back is slimmer, so it stands a hair further in, to come as far over the glass as before)
  // its backrest's back just left of the window's left edge and its armrest a fifth up the screen: where Àlex placed
  // it on the canvas (08-11; on a 390 × 844 phone, 40 px left and 43 px lower than before). Its cushion lands behind
  // the day's ruler: room.ts keeps it in shade so the ruler's hours read (Àlex, 08-11, check_ruler_foot). On a short
  // phone, whose window ends higher, it rises until its headrest is over the corner (23-12)
  const scale = .6, x = win.x*A - .002, y0 = Math.max(.204 - ARMREST*scale, win.y + .1 - HEAD*scale);
  const seats: Seat[] = [
    { x, y0, scale, dir: 1, handle: true },
    { x: x - .17*scale, y0, scale, dir: -1, handle: false },
  ];
  // the weekend bag alone, in the gap right of the ticket: with the case one of the two was always cut by the edge
  return { m, floorY, cx, seats, eye, strip, joints, rack: rf, hammer: null, bin: null, luggage: fits ? { suitcase: null, bag: .762*A } : null };
}

// the shade the wall keeps behind the words of the board (watercolor.frag), from their box: out to the sides and,
// on a phone, down to the floor (on a wide screen the seats' cushions keep their light between the rows and the ruler); or on a phone on its side, where the window stands beside the board, from the window's edge out
export function shade(box: Win, win: Win, wide: boolean): Win {
  return { x: box.x < win.z ? -.2 : win.z, y: wide ? box.y : -.2, z: 1.2, w: box.w };
}
