Build a stock list for a small shop, kept in memory.

- The heading is "Stock". It starts with four products: Rice, 40 in stock, price ₹60; Lentils, 5, ₹120; Tea, 12, ₹250; Sugar, 0, ₹45.
- A table has the columns "Product", "In stock" and "Price", with one row for each product. A product with fewer than 10 in stock also shows "Low", and one with none shows "Sold out" instead of "Low".
- The three column headings are buttons with those names. Pressing one sorts the rows by it, smallest first; pressing the same one again puts the largest first. At the start the rows are sorted by Product. The heading in use tells assistive technology its direction with aria-sort ("ascending" or "descending"), and the others have no aria-sort.
- The sort is in the address as ?sort=price&dir=desc (sort is product, stock or price; dir is asc or desc). Opening such an address sorts that way.
- Each row has a checkbox named "Select Rice" and so on. While any are ticked, a line reads "2 selected" and a button "Remove selected" shows. Sorting keeps what is ticked.
- "Remove selected" removes them at once and shows "Removed 2 products" with a button "Undo", which brings them back in their places, not ticked. "Undo" and its message go away when it is pressed, or when something else is removed.
- Each row has buttons "Add one Rice" and "Take one Rice". Taking is disabled at 0. The table follows at once, sorting included.
- When every product has been removed, "Nothing in stock" shows instead of the table.
