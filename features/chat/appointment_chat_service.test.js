const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getChatWindow,
  isChatOpen,
} = require("./appointment_chat_service");

const appointment = {
  date: new Date("2026-12-02T10:00:00.000Z"),
  durationMinutes: 30,
  status: "upcoming",
};

test("opens appointment chat exactly at the start and closes at slot end", () => {
  const { startsAt, endsAt } = getChatWindow(appointment);
  assert.equal(isChatOpen(appointment, startsAt), true);
  assert.equal(isChatOpen(appointment, new Date("2026-12-02T10:29:59.999Z")), true);
  assert.equal(isChatOpen(appointment, endsAt), false);
  assert.equal(isChatOpen(appointment, new Date("2026-12-02T09:59:59.999Z")), false);
});

test("does not allow chat for a non-upcoming appointment", () => {
  assert.equal(
    isChatOpen({ ...appointment, status: "missed" }, new Date("2026-12-02T10:05:00.000Z")),
    false
  );
});
