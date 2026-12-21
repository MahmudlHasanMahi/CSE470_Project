import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useMe } from "../../../api/users.api.js";

// Sends a user to the area that matches their role (e.g. a manager who opens /employee/...)
export default function useRoleRedirect(area) {
  const navigate = useNavigate();
  const { data: user } = useMe();

  useEffect(() => {
    if (!user?.role) return;
    const home = user.role === "employee" ? "employee" : "manager";
    if (home !== area) navigate(`/${home}/dashboard`, { replace: true });
  }, [user?.role, area, navigate]);
}