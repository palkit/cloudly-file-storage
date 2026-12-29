import { ChevronDown } from "lucide-react";

export default function SelectField({ children, className = "", wrapperClassName = "", ...props }) {
  return <span className={`select-field ${wrapperClassName}`}>
    <select {...props} className={`select-field-control ${className}`}>{children}</select>
    <ChevronDown aria-hidden="true" className="select-field-chevron" size={15} />
  </span>;
}
