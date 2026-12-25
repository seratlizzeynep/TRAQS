// A person in a list: name and job title on the first line, e-mail below. The user name is only
// shown when there is no full name.
export default function PersonName({ person, fallback, children }) {
  return (
    <span className="person-name">
      <strong>{person?.full_name || fallback}</strong>
      {person?.title && <span className="person-title"> · {person.title}</span>}
      {children}
      {person?.email && <small className="person-modules">{person.email}</small>}
    </span>
  );
}
