Build an order desk for a small shop, kept in memory.

- The heading is "Orders". It starts with three open orders: number 1 for Asha, ₹500; number 2 for Ravi, ₹200; number 3 for Neha, ₹900.
- Two tabs, "Open" and "Done", show the orders of that kind. They are real tabs for a screen reader, and the left and right arrow keys move between them.
- Each tab shows a table with the columns "Number", "Customer" and "Amount", and a last one for buttons. "Customer" and "Amount" are buttons that sort the rows, smallest first and then the other way round, with aria-sort on the column in use only. Amounts sort as numbers.
- An open order's row has a button "Finish order 1" (with its number), which moves it to Done.
- To add an order: a field "Customer" that suggests names while typing, from Asha, Kiran, Meera, Neha, Ravi and Sana, whatever the capitals. Suggestions can be picked with the arrow keys and Enter, or by pressing one. A field "Amount" takes a whole number above 0. The button "Add order" adds an open order with the next number and empties both fields. A customer not on the list shows "Choose a customer from the list", and a bad amount shows "Enter an amount"; then nothing is added.
- After adding, the message "Added order 4" shows, and goes by itself within ten seconds.
- A button "Actions" opens a menu with "Finish all" and "Delete done orders". It is a real menu for a screen reader: the arrow keys move in it, Escape closes it and returns to the button, and pressing elsewhere closes it.
- "Finish all" moves every open order to Done and shows "Finished 3 orders" with a button "Undo", which moves those same orders back.
