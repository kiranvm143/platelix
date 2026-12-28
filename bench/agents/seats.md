Build a page for booking seats at a small theatre. The server is at the same address as the page.

- GET /api/seats answers [{"id":"A1","price":200,"taken":false}, ...]. The heading is "Choose your seats". Until the answer comes, "Loading seats" shows.
- Each seat is a button named like "A1, ₹200". A taken one is named "A3, taken" and is disabled. Pressing a seat chooses it, and pressing it again lets it go. aria-pressed is "true" or "false" on every seat that is not taken.
- A line reads "No seats chosen", "1 seat, ₹200" or "2 seats, ₹450".
- At most three can be chosen. Pressing a fourth does not choose it, and shows "You can choose up to 3 seats". The message goes when a seat is let go.
- If four seconds pass after the last press on a seat while any are chosen, all are let go and "Your seats were released" shows. That message goes with the next press on a seat.
- A field "Your name" and a button "Book". Book with no name shows "Enter your name" by the field; with no seats it shows "Choose a seat first". Neither sends anything.
- Book sends POST /api/bookings with {"name":"Om","seats":["A1","B1"]}, seats in the order the server listed them. While it is on its way the button is disabled, and seats are not released.
- 201 means booked: the address becomes /done, with the heading "Booked" and the line "Om: A1, B1". Opening /done directly goes to /.
- 409 answers {"taken":["B1"]}. Show "Sorry, B1 has just been taken". That seat becomes taken, the others stay chosen, and Book works again.
