Build a contacts app for an existing server.

- GET /api/contacts gives [{"id":1,"name":"Asha Patil","email":"asha@example.com"}, ...]. POST /api/contacts with {"name":"...","email":"..."} answers 201 with the new contact including its id, or 422 with {"field":"email","message":"..."}.
- "/" has the heading "Contacts", a search field labelled "Search" that narrows the list by name whatever the case, and one link per contact whose text is the name. The search text is kept in the address as ?q= so that a reload keeps it. When nothing matches it reads "No contacts found".
- "/contact/1" has the name as its heading, shows the email, and has a link "All contacts". An id that does not exist reads "No such contact".
- "/new", reached by a link "Add contact", has fields labelled "Name" and "Email" and a button "Save". Name must not be empty and email must contain @; otherwise show a message at the field and send nothing. A 422 shows its message at the field it names. After saving, go to the new contact's page, and the list has it.
- While the list loads it reads "Loading". If it cannot be loaded it reads "Could not load contacts" with a button "Try again" that does.
